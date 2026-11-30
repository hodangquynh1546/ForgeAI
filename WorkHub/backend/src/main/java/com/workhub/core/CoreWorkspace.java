package com.workhub.core;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** The workspace where projects created by a ForgeAI Core owner are placed (one team per project inside it). */
@Entity
@Table(name = "core_workspaces")
public class CoreWorkspace {

	@Id
	@Column(name = "core_user_id", length = 64)
	private String coreUserId;

	@Column(name = "workspace_id", nullable = false)
	private UUID workspaceId;

	protected CoreWorkspace() {
	}

	CoreWorkspace(String coreUserId, UUID workspaceId) {
		this.coreUserId = coreUserId;
		this.workspaceId = workspaceId;
	}

	UUID getWorkspaceId() {
		return workspaceId;
	}

}
