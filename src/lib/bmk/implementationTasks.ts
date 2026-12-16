export const implementationEvidenceIds = ["subscription", "companySettings", "chart"] as const;
export type ImplementationEvidenceId = (typeof implementationEvidenceIds)[number];

export const implementationTaskIds = [
  "postingRules",
  "usersRoles",
  "dataMigration",
  "uat",
  "goLive",
] as const;
export type ImplementationTaskId = (typeof implementationTaskIds)[number];

export const implementationRoleIds = [
  "groupAdmin",
  "companyAdmin",
  "journalMaker",
  "journalChecker",
  "journalPoster",
] as const;
export type ImplementationRoleId = (typeof implementationRoleIds)[number];

export type ImplementationDependencyId = ImplementationEvidenceId | ImplementationTaskId;

/**
 * Suggested rollout order and role accountability only. This is not a task assignment
 * or readiness record; the center must continue to require server evidence for status.
 */
export const implementationTasks: ReadonlyArray<{
  id: ImplementationTaskId;
  dependencies: ReadonlyArray<ImplementationDependencyId>;
  suggestedRoles: ReadonlyArray<ImplementationRoleId>;
}> = [
  {
    id: "postingRules",
    dependencies: ["subscription", "companySettings", "chart"],
    suggestedRoles: ["companyAdmin", "journalChecker"],
  },
  {
    id: "usersRoles",
    dependencies: ["subscription", "companySettings"],
    suggestedRoles: ["groupAdmin", "companyAdmin"],
  },
  {
    id: "dataMigration",
    dependencies: ["postingRules", "usersRoles", "chart"],
    suggestedRoles: ["journalMaker", "journalChecker", "journalPoster"],
  },
  {
    id: "uat",
    dependencies: ["postingRules", "usersRoles", "dataMigration"],
    suggestedRoles: ["companyAdmin", "journalMaker", "journalChecker", "journalPoster"],
  },
  {
    id: "goLive",
    dependencies: ["subscription", "companySettings", "uat"],
    suggestedRoles: ["groupAdmin", "companyAdmin", "journalPoster"],
  },
];
