export function sendAdminRequest(
  path: string,
  method: "POST" | "PATCH",
  data?: object,
) {
  return fetch("/api/v1/" + path, {
    method,
    ...(data && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }),
  });
}
