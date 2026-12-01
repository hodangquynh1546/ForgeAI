package com.workhub.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.workhub.support.CoreTokens;
import com.workhub.support.TestApi;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Tasks remember the use case and spec version they follow; a newer version flags them with the diff. */
@SpringBootTest(properties = "workhub.integration.webhook-secret=req-change-key")
@AutoConfigureMockMvc
class RequirementChangeTests {

	private static final String KEY = "req-change-key";

	@Autowired
	private MockMvc mockMvc;

	private String bearer;

	private String coreProjectId;

	private UUID projectId;

	@BeforeEach
	void project() throws Exception {
		String coreId = UUID.randomUUID().toString().replace("-", "").substring(0, 24);
		String email = TestApi.uniqueEmail();
		bearer = "Bearer " + CoreTokens.token(coreId, email, "Chủ");
		coreProjectId = UUID.randomUUID().toString();
		String result = mockMvc
			.perform(post("/api/integrations/core/events").header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
				.content(String.format("{\"projects\":[{\"coreProjectId\":\"%s\",\"name\":\"Đặt hàng\",\"archived\":false,"
						+ "\"owner\":{\"coreId\":\"%s\",\"email\":\"%s\",\"name\":\"Chủ\",\"role\":\"owner\"},\"members\":[]}]}",
						coreProjectId, coreId, email)))
			.andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString();
		projectId = UUID.fromString(JsonPath.read(result, "$.projects[0].workProjectId"));
	}

	private String createTask(String usecaseId, String version) throws Exception {
		String body = mockMvc
			.perform(post("/api/projects/" + projectId + "/issues").header("Authorization", bearer)
				.contentType(MediaType.APPLICATION_JSON)
				.content(String.format("{\"type\":\"TASK\",\"title\":\"API đặt hàng\",\"usecaseId\":\"%s\",\"specVersion\":\"%s\"}", usecaseId, version)))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.spec.usecaseId").value(usecaseId))
			.andExpect(jsonPath("$.spec.specVersion").value(version))
			.andReturn().getResponse().getContentAsString();
		return JsonPath.read(body, "$.id");
	}

	private int report(String version, String changes) throws Exception {
		String body = mockMvc
			.perform(post("/api/integrations/core/requirement-changes").header("X-Integration-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON)
				.content(String.format("{\"coreProjectId\":\"%s\",\"version\":\"%s\",\"changes\":[%s]}", coreProjectId, version, changes)))
			.andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString();
		return JsonPath.read(body, "$.flagged");
	}

	@Test
	void aChangedUseCaseFlagsOlderTasksUntilTheAssigneeDecides() throws Exception {
		String old = createTask("uc-order", "1.0");
		createTask("uc-pay", "1.1");

		int flagged = report("1.1", "{\"usecaseId\":\"uc-order\",\"name\":\"Đặt hàng\",\"diff\":\"- Bước 2: nhập địa chỉ\\n+ Bước 2: chọn địa chỉ đã lưu\"},"
				+ "{\"usecaseId\":\"uc-pay\",\"name\":\"Thanh toán\",\"diff\":\"+ x\"}");
		assertThat(flagged).isEqualTo(1); // the payment task is already on 1.1

		mockMvc.perform(get("/api/issues/" + old).header("Authorization", bearer))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.issue.spec.change.fromVersion").value("1.0"))
			.andExpect(jsonPath("$.issue.spec.change.toVersion").value("1.1"))
			.andExpect(jsonPath("$.issue.spec.change.diff").value("- Bước 2: nhập địa chỉ\n+ Bước 2: chọn địa chỉ đã lưu"));
		mockMvc.perform(get("/api/projects/" + projectId + "/requirement-changes").header("Authorization", bearer))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(1))
			.andExpect(jsonPath("$[0].spec.change.diff").doesNotExist()); // lists stay light

		// a second newer version keeps "from" = the version the task was built on
		report("1.2", "{\"usecaseId\":\"uc-order\",\"name\":\"Đặt hàng\",\"diff\":\"+ thêm\"}");
		mockMvc.perform(get("/api/issues/" + old).header("Authorization", bearer))
			.andExpect(jsonPath("$.issue.spec.change.fromVersion").value("1.0"))
			.andExpect(jsonPath("$.issue.spec.change.toVersion").value("1.2"));

		mockMvc
			.perform(post("/api/issues/" + old + "/requirement-change/ack").header("Authorization", bearer)
				.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"KEEP\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.spec.specVersion").value("1.2"))
			.andExpect(jsonPath("$.spec.change").doesNotExist());
		mockMvc
			.perform(post("/api/issues/" + old + "/requirement-change/ack").header("Authorization", bearer)
				.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"KEEP\"}"))
			.andExpect(status().isConflict());
	}

	@Test
	void reworkSendsTheTaskBackToToDoAndRemovedUseCasesUnlink() throws Exception {
		String task = createTask("uc-report", "2.0");
		mockMvc.perform(put("/api/issues/" + task + "/status").header("Authorization", bearer)
			.contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"DONE\"}")).andExpect(status().isOk());

		report("2.1", "{\"usecaseId\":\"uc-report\",\"name\":\"Báo cáo\",\"removed\":true}");
		mockMvc.perform(get("/api/issues/" + task).header("Authorization", bearer))
			.andExpect(jsonPath("$.issue.spec.change.removed").value(true));

		mockMvc
			.perform(post("/api/issues/" + task + "/requirement-change/ack").header("Authorization", bearer)
				.contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"REWORK\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("TO_DO"))
			.andExpect(jsonPath("$.spec").doesNotExist());
	}

	@Test
	void coreReadsTheTasksOfItsUseCases() throws Exception {
		createTask("uc-progress", "1.0");
		mockMvc.perform(get("/api/integrations/core/projects/" + coreProjectId + "/usecase-issues").header("X-Integration-Key", KEY))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(1))
			.andExpect(jsonPath("$[0].spec.usecaseId").value("uc-progress"))
			.andExpect(jsonPath("$[0].status").value("TO_DO"));
		mockMvc.perform(get("/api/integrations/core/projects/" + coreProjectId + "/usecase-issues"))
			.andExpect(status().isForbidden());
	}

	@Test
	void tasksCanBeLinkedLaterAndOnlyCoreReportsChanges() throws Exception {
		String body = mockMvc
			.perform(post("/api/projects/" + projectId + "/issues").header("Authorization", bearer)
				.contentType(MediaType.APPLICATION_JSON).content("{\"type\":\"TASK\",\"title\":\"Chưa gắn\"}"))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.spec").doesNotExist())
			.andReturn().getResponse().getContentAsString();
		String id = JsonPath.read(body, "$.id");
		mockMvc
			.perform(put("/api/issues/" + id + "/usecase").header("Authorization", bearer)
				.contentType(MediaType.APPLICATION_JSON).content("{\"usecaseId\":\"uc-x\",\"specVersion\":\"1.0\"}"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.spec.usecaseId").value("uc-x"));

		mockMvc
			.perform(post("/api/integrations/core/requirement-changes").contentType(MediaType.APPLICATION_JSON)
				.content("{\"coreProjectId\":\"" + coreProjectId + "\",\"version\":\"9\",\"changes\":[]}"))
			.andExpect(status().isForbidden());
	}


	@Autowired
	private com.workhub.project.ProjectRepository projectRepository;

	@Test
	void phaseOneProjectsAreFoundByTheirOwnIdOnceAndThenTiedToCore() throws Exception {
		createTask("uc-pay", "1.0");
		// như dự án do ForgeBridge tạo: chưa biết id của Lõi
		projectRepository.findById(projectId).ifPresent((p) -> { p.linkCore(null); projectRepository.save(p); });
		String newCore = UUID.randomUUID().toString();
		String change = "{\"usecaseId\":\"uc-pay\",\"name\":\"Thanh toán\",\"diff\":\"+ mới\"}";
		mockMvc
			.perform(post("/api/integrations/core/requirement-changes").header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
				.content(String.format("{\"coreProjectId\":\"%s\",\"workProjectId\":\"%s\",\"version\":\"1.1\",\"changes\":[%s]}", newCore, projectId, change)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.flagged").value(1));
		org.assertj.core.api.Assertions.assertThat(projectRepository.findById(projectId).orElseThrow().getCoreProjectId()).isEqualTo(newCore);

		// một dự án đã gắn Lõi khác thì không bị chiếm bằng id của nó
		mockMvc
			.perform(post("/api/integrations/core/requirement-changes").header("X-Integration-Key", KEY).contentType(MediaType.APPLICATION_JSON)
				.content(String.format("{\"coreProjectId\":\"%s\",\"workProjectId\":\"%s\",\"version\":\"1.2\",\"changes\":[%s]}", UUID.randomUUID(), projectId, change)))
			.andExpect(status().isNotFound());
	}

}
