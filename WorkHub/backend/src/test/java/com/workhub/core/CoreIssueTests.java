package com.workhub.core;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;

import com.workhub.support.CoreTokens;
import com.workhub.support.TestApi;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Core posts the result of an AI coding run on the task, as the requester when they are a member. */
@SpringBootTest(properties = "workhub.integration.webhook-secret=core-issue-key")
@AutoConfigureMockMvc
class CoreIssueTests {

	private static final String KEY = "core-issue-key";

	@Autowired
	private MockMvc mockMvc;

	@Test
	void coreCommentsOnTheTaskAsTheRequesterOrTheManager() throws Exception {
		String coreId = UUID.randomUUID().toString().replace("-", "").substring(0, 24);
		String email = TestApi.uniqueEmail();
		String bearer = "Bearer " + CoreTokens.token(coreId, email, "Chủ");
		String coreProjectId = UUID.randomUUID().toString();
		String events = mockMvc
			.perform(post("/api/integrations/core/events").header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
				.content(String.format("{\"projects\":[{\"coreProjectId\":\"%s\",\"name\":\"Kho\",\"archived\":false,"
						+ "\"owner\":{\"coreId\":\"%s\",\"email\":\"%s\",\"name\":\"Chủ\",\"role\":\"owner\"},\"members\":[]}]}",
						coreProjectId, coreId, email)))
			.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		String projectId = JsonPath.read(events, "$.projects[0].workProjectId");
		String issue = JsonPath.read(mockMvc
			.perform(post("/api/projects/" + projectId + "/issues").header("Authorization", bearer).contentType(MediaType.APPLICATION_JSON)
				.content("{\"type\":\"TASK\",\"title\":\"Đăng nhập\"}"))
			.andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");

		String url = "/api/integrations/core/issues/" + issue + "/comments";
		mockMvc.perform(post(url).contentType(MediaType.APPLICATION_JSON).content("{\"coreUserId\":\"" + coreId + "\",\"body\":\"x\"}"))
			.andExpect(status().isForbidden());
		mockMvc.perform(post(url).header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
				.content("{\"coreUserId\":\"" + coreId + "\",\"body\":\"AI đã mở PR #7\"}"))
			.andExpect(status().isOk());
		// someone unknown here: written as the project manager instead
		mockMvc.perform(post(url).header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
				.content("{\"coreUserId\":\"nobody\",\"body\":\"CI đạt\"}"))
			.andExpect(status().isOk());
		mockMvc.perform(post(url).header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON).content("{\"body\":\" \"}"))
			.andExpect(status().isBadRequest());

		mockMvc.perform(get("/api/issues/" + issue + "/comments").header("Authorization", bearer))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(2))
			.andExpect(jsonPath("$[0].body").value("AI đã mở PR #7"))
			.andExpect(jsonPath("$[0].author.fullName").value("Chủ"));
		mockMvc.perform(get("/api/issues/" + issue).header("Authorization", bearer))
			.andExpect(jsonPath("$.issue.status").value("TO_DO")); // the AI never moves the task
	}

}
