package com.workhub.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;

import com.workhub.project.ProjectMember;
import com.workhub.project.ProjectMemberRepository;
import com.workhub.project.ProjectRepository;
import com.workhub.project.ProjectRole;
import com.workhub.project.ProjectStatus;
import com.workhub.support.TestApi;
import com.workhub.user.UserRepository;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** ForgeAI Core owns users, projects and members; its one-way events shape them here. */
@SpringBootTest(properties = "workhub.integration.webhook-secret=core-events-key")
@AutoConfigureMockMvc
class CoreEventsTests {

	private static final String KEY = "core-events-key";

	@Autowired
	private MockMvc mockMvc;

	@Autowired
	private ProjectRepository projects;

	@Autowired
	private ProjectMemberRepository members;

	@Autowired
	private UserRepository users;

	private record Person(String coreId, String email, String name) {

		static Person fresh(String name) {
			return new Person(UUID.randomUUID().toString().replace("-", "").substring(0, 24), TestApi.uniqueEmail(), name);
		}

		String json(String role) {
			return String.format("{\"coreId\":\"%s\",\"email\":\"%s\",\"name\":\"%s\",\"role\":\"%s\"}", coreId, email, name, role);
		}

	}

	private static String project(String coreProjectId, UUID workHint, String name, boolean archived, Person owner,
			Map<Person, String> others) {
		String list = others.entrySet().stream().map((e) -> e.getKey().json(e.getValue())).collect(Collectors.joining(","));
		return String.format("{\"projects\":[{\"coreProjectId\":\"%s\",%s\"name\":\"%s\",\"description\":\"Mô tả\",\"archived\":%s,"
				+ "\"owner\":%s,\"members\":[%s]}]}", coreProjectId, (workHint == null) ? "" : "\"workProjectId\":\"" + workHint + "\",",
				name, archived, owner.json("owner"), list);
	}

	private String send(String body) throws Exception {
		return mockMvc
			.perform(post("/api/integrations/core/events").header("X-Integration-Key", KEY)
				.contentType(MediaType.APPLICATION_JSON)
				.content(body))
			.andExpect(status().isOk())
			.andReturn().getResponse().getContentAsString();
	}

	private Map<String, Set<ProjectRole>> rolesByEmail(UUID projectId) {
		return members.findAllByProjectId(projectId).stream().collect(Collectors.groupingBy(
				(m) -> users.findById(m.getUserId()).orElseThrow().getEmail(),
				Collectors.mapping(ProjectMember::getRole, Collectors.toSet())));
	}

	@Test
	void aNewCoreProjectIsCreatedWithItsMembersAndAppliedOnlyOnce() throws Exception {
		Person owner = Person.fresh("Chủ Lõi");
		Person dev = Person.fresh("Dev");
		Person viewer = Person.fresh("Xem");
		String coreProjectId = UUID.randomUUID().toString();
		String body = project(coreProjectId, null, "Bán hàng Online", false, owner, Map.of(dev, "editor", viewer, "viewer"));

		String first = send(body);
		assertThat((List<?>) JsonPath.read(first, "$.failures")).isEmpty();
		assertThat((Boolean) JsonPath.read(first, "$.projects[0].created")).isTrue();
		UUID projectId = UUID.fromString(JsonPath.read(first, "$.projects[0].workProjectId"));
		assertThat((String) JsonPath.read(first, "$.projects[0].key")).isEqualTo("BANHANGO");

		var project = projects.findById(projectId).orElseThrow();
		assertThat(project.getCoreProjectId()).isEqualTo(coreProjectId);
		assertThat(rolesByEmail(projectId)).isEqualTo(Map.of(owner.email(), Set.of(ProjectRole.PROJECT_MANAGER),
				dev.email(), Set.of(ProjectRole.DEVELOPER), viewer.email(), Set.of(ProjectRole.STAKEHOLDER)));

		String again = send(body);
		assertThat((Boolean) JsonPath.read(again, "$.projects[0].created")).isFalse();
		assertThat((String) JsonPath.read(again, "$.projects[0].workProjectId")).isEqualTo(projectId.toString());
		assertThat(rolesByEmail(projectId)).hasSize(3);
	}

	@Test
	void membershipFollowsCoreButKeepsScrumRolesOfTheSameClass() throws Exception {
		Person owner = Person.fresh("Chủ");
		Person sm = Person.fresh("Scrum Master");
		Person leaving = Person.fresh("Rời đi");
		Person promoted = Person.fresh("Lên editor");
		String coreProjectId = UUID.randomUUID().toString();
		String created = send(project(coreProjectId, null, "Kho", false, owner,
				Map.of(sm, "editor", leaving, "editor", promoted, "viewer")));
		UUID projectId = UUID.fromString(JsonPath.read(created, "$.projects[0].workProjectId"));

		// someone gives the Scrum Master role in this module
		UUID smId = users.findByEmail(sm.email()).orElseThrow().getId();
		mockMvc
			.perform(put("/api/projects/" + projectId + "/members/" + smId)
				.header("Authorization", "Bearer " + com.workhub.support.CoreTokens.token(owner.coreId(), owner.email(), owner.name()))
				.contentType(MediaType.APPLICATION_JSON)
				.content("{\"roles\":[\"SCRUM_MASTER\"]}"))
			.andExpect(status().is2xxSuccessful());

		send(project(coreProjectId, null, "Kho", false, owner, Map.of(sm, "editor", promoted, "editor")));
		assertThat(rolesByEmail(projectId)).isEqualTo(Map.of(owner.email(), Set.of(ProjectRole.PROJECT_MANAGER),
				sm.email(), Set.of(ProjectRole.SCRUM_MASTER), promoted.email(), Set.of(ProjectRole.DEVELOPER)));
	}

	@Test
	void ownershipMovesTheManagerRoleAndRenamesFollow() throws Exception {
		Person owner = Person.fresh("Chủ cũ");
		Person next = Person.fresh("Chủ mới");
		String coreProjectId = UUID.randomUUID().toString();
		String created = send(project(coreProjectId, null, "Nhân sự", false, owner, Map.of(next, "editor")));
		UUID projectId = UUID.fromString(JsonPath.read(created, "$.projects[0].workProjectId"));

		send(project(coreProjectId, null, "Nhân sự 2", false, next, Map.of(owner, "viewer")));
		assertThat(rolesByEmail(projectId)).isEqualTo(Map.of(next.email(), Set.of(ProjectRole.PROJECT_MANAGER),
				owner.email(), Set.of(ProjectRole.STAKEHOLDER)));
		assertThat(projects.findById(projectId).orElseThrow().getName()).isEqualTo("Nhân sự 2");
	}

	@Test
	void archivingAndRestoringFollowCore() throws Exception {
		Person owner = Person.fresh("Chủ");
		String coreProjectId = UUID.randomUUID().toString();
		UUID projectId = UUID.fromString(JsonPath.read(send(project(coreProjectId, null, "Lưu trữ", false, owner, Map.of())),
				"$.projects[0].workProjectId"));

		send(project(coreProjectId, null, "Lưu trữ", true, owner, Map.of()));
		assertThat(projects.findById(projectId).orElseThrow().getStatus()).isEqualTo(ProjectStatus.ARCHIVED);
		send(project(coreProjectId, null, "Lưu trữ", true, owner, Map.of())); // no-op on an archived project
		send(project(coreProjectId, null, "Lưu trữ", false, owner, Map.of()));
		assertThat(projects.findById(projectId).orElseThrow().getStatus()).isEqualTo(ProjectStatus.ACTIVE);
	}

	@Test
	void anExistingProjectIsLinkedInsteadOfDuplicated() throws Exception {
		TestApi.Session manager = TestApi.register(mockMvc);
		UUID workspace = TestApi.createWorkspace(mockMvc, manager, "WS " + UUID.randomUUID());
		UUID team = TestApi.createTeam(mockMvc, manager, workspace, "Team");
		UUID existing = TestApi.createProject(mockMvc, manager, team, TestApi.uniqueKey());
		Person owner = new Person(UUID.randomUUID().toString().substring(0, 24), manager.email(), "Quản lý");
		String coreProjectId = UUID.randomUUID().toString();

		String result = send(project(coreProjectId, existing, "Đã có", false, owner, Map.of()));
		assertThat((Boolean) JsonPath.read(result, "$.projects[0].created")).isFalse();
		assertThat((String) JsonPath.read(result, "$.projects[0].workProjectId")).isEqualTo(existing.toString());
		assertThat(projects.findById(existing).orElseThrow().getCoreProjectId()).isEqualTo(coreProjectId);
		assertThat(users.findById(manager.userId()).orElseThrow().getCoreId()).isEqualTo(owner.coreId());

		// another Core project cannot take it
		String other = send(project(UUID.randomUUID().toString(), existing, "Khác", false, owner, Map.of()));
		assertThat((String) JsonPath.read(other, "$.failures[0].code")).isEqualTo("PROJECT_LINKED_ELSEWHERE");
	}

	@Test
	void usersAreCreatedAndLockedFromCore() throws Exception {
		Person p = Person.fresh("Bị khoá");
		send(String.format("{\"users\":[{\"coreId\":\"%s\",\"email\":\"%s\",\"name\":\"%s\",\"locked\":true}]}", p.coreId(), p.email(), p.name()));
		var user = users.findByEmail(p.email()).orElseThrow();
		assertThat(user.getCoreId()).isEqualTo(p.coreId());
		assertThat(user.isLocked()).isTrue();
	}

	@Test
	void onlyCoreMaySendEvents() throws Exception {
		mockMvc.perform(post("/api/integrations/core/events").contentType(MediaType.APPLICATION_JSON).content("{}"))
			.andExpect(status().isForbidden());
	}

}
