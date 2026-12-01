package com.workhub.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.UUID;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;

import com.workhub.support.CoreTokens;
import com.workhub.support.TestApi;
import com.workhub.user.UserRepository;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** The shared login: tokens issued by ForgeAI Core are accepted and mapped onto this module's users. */
@SpringBootTest
@AutoConfigureMockMvc
class CoreTokenTests {

	static final String CORE_SECRET = CoreTokens.SECRET;

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private UserRepository users;

	static String coreToken(String secret, Map<String, Object> extra) {
		return CoreTokens.token(secret, extra);
	}

	static String coreToken(String coreId, String email, String name) {
		return CoreTokens.token(coreId, email, name);
	}

	private static String coreId() {
		return UUID.randomUUID().toString().replace("-", "").substring(0, 24);
	}

	private String meId(String token) throws Exception {
		String body = mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + token))
			.andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString();
		return JsonPath.read(body, "$.id");
	}

	@Test
	void coreTokenCreatesTheUserOnFirstUseAndReusesItAfterwards() throws Exception {
		String coreId = coreId();
		String email = TestApi.uniqueEmail();
		String first = meId(coreToken(coreId, email, "Người Lõi"));
		String second = meId(coreToken(coreId, email.toUpperCase(), "Người Lõi"));

		assertThat(second).isEqualTo(first);
		var user = users.findById(UUID.fromString(first)).orElseThrow();
		assertThat(user.getCoreId()).isEqualTo(coreId);
		assertThat(user.getEmail()).isEqualTo(email);
		assertThat(user.isEmailVerified()).isTrue();
	}

	@Test
	void coreTokenClaimsTheExistingAccountWithTheSameEmail() throws Exception {
		TestApi.Session existing = TestApi.register(mockMvc);
		String coreId = coreId();

		assertThat(meId(coreToken(coreId, existing.email(), "Ai đó"))).isEqualTo(existing.userId().toString());
		assertThat(users.findById(existing.userId()).orElseThrow().getCoreId()).isEqualTo(coreId);
	}

	@Test
	void nameChangesInCoreFollowOnTheNextRequest() throws Exception {
		String coreId = coreId();
		String email = TestApi.uniqueEmail();
		meId(coreToken(coreId, email, "Tên cũ"));
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + coreToken(coreId, email, "Tên mới")))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.fullName").value("Tên mới"));
	}

	@Test
	void tokenOfAUserWhoMustChangeTheTemporaryPasswordIsRefused() throws Exception {
		String token = coreToken(CORE_SECRET,
				Map.of("sub", coreId(), "email", TestApi.uniqueEmail(), "name", "x", "pwd_change", true));
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
	}

	@Test
	void refreshTokensAndForgedTokensAreRefused() throws Exception {
		String refresh = coreToken(CORE_SECRET, Map.of("sub", coreId(), "email", TestApi.uniqueEmail(), "typ", "offline"));
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + refresh)).andExpect(status().isUnauthorized());

		String forged = coreToken("someone-else-secret-0123456789-0123456789",
				Map.of("sub", coreId(), "email", TestApi.uniqueEmail()));
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + forged)).andExpect(status().isUnauthorized());
	}

	@Test
	void ownTokensStillWork() throws Exception {
		TestApi.Session session = TestApi.register(mockMvc);
		mockMvc.perform(get("/api/me").header("Authorization", "Bearer " + session.accessToken()))
			.andExpect(status().isOk());
	}

	@Test
	void coreUsersWorkWithProjects() throws Exception {
		String token = coreToken(coreId(), TestApi.uniqueEmail(), "Chủ workspace");
		mockMvc
			.perform(post("/api/workspaces").header("Authorization", "Bearer " + token)
				.contentType(MediaType.APPLICATION_JSON)
				.content(TestApi.json("name", "Lõi " + UUID.randomUUID())))
			.andExpect(status().isCreated());
	}

}
