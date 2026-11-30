package com.workhub.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import com.workhub.support.TestApi;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** With self-registration off (production default), accounts only come from ForgeAI Core or the integration. */
@SpringBootTest(properties = { "workhub.core.self-registration=false", "workhub.integration.webhook-secret=closed-test-key" })
@AutoConfigureMockMvc
class RegistrationClosedTests {

	@Autowired
	private MockMvc mockMvc;

	@Test
	void publicSignUpIsRefused() throws Exception {
		mockMvc
			.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
				.content(TestApi.json("email", TestApi.uniqueEmail(), "password", TestApi.PASSWORD, "fullName", "Ai đó")))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("REGISTRATION_DISABLED"));
	}

	@Test
	void connectWithRegisterIsRefusedForPeopleButAllowedForTheIntegration() throws Exception {
		mockMvc
			.perform(post("/api/integrations/connect").contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + TestApi.uniqueEmail() + "\",\"password\":\"" + TestApi.PASSWORD + "\",\"register\":true}"))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("REGISTRATION_DISABLED"));

		mockMvc
			.perform(post("/api/integrations/connect").header("X-Integration-Key", "closed-test-key")
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"email\":\"" + TestApi.uniqueEmail() + "\",\"password\":\"" + TestApi.PASSWORD + "\",\"register\":true}"))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.registered").value(true));
	}

}
