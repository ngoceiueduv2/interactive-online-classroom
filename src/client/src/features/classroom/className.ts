export function classroomName(
  workspaceId: string,
  label?: string | null,
  fallback = "Lớp",
) {
  return label || `${fallback} ${workspaceId.slice(0, 8).toUpperCase()}`;
}
