import {
  expect,
  test as base,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from "@playwright/test";

export type Seat = { context: BrowserContext; page: Page };

export function adminCredentials() {
  const username = process.env.ILW_TEST_ADMIN_USERNAME;
  const password = process.env.ILW_TEST_ADMIN_PASSWORD;
  if (!username || !password)
    throw new Error(
      "Set ILW_TEST_ADMIN_USERNAME and ILW_TEST_ADMIN_PASSWORD for the disposable app.",
    );
  return { username, password };
}

let adminState: Awaited<ReturnType<APIRequestContext["storageState"]>>;
export const test = base.extend<{ admin: APIRequestContext }>({
  admin: async ({ playwright, baseURL }, use) => {
    const api = await playwright.request.newContext({
      baseURL,
      storageState: adminState,
    });
    try {
      if (!adminState) {
        const login = await api.post("/api/v1/login", {
          data: adminCredentials(),
        });
        expect(login.status()).toBe(200);
        adminState = await api.storageState();
      }
      await use(api);
    } finally {
      await api.dispose();
    }
  },
});

export async function createRoom(request: APIRequestContext, label?: string) {
  const participants = await request.get("/api/v1/accounts");
  expect(participants.status()).toBe(200);
  const accounts = (await participants.json()) as {
    id: string;
    username: string;
  }[];
  const response = await request.post("/api/v1/workspaces", {
    data: {
      label,
      teacherId: accounts.find((account) => account.username === "teacher1")
        ?.id,
      studentId: accounts.find((account) => account.username === "student1")
        ?.id,
    },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as {
    workspaceId: string;
    teacherPath: string;
    studentPath: string;
  };
}

export async function join(seat: Seat) {
  await seat.page
    .getByRole("button", { name: "Vào phòng", exact: true })
    .click();
}

export async function connected(...seats: Seat[]) {
  await Promise.all(
    seats.map(({ page }) =>
      expect(page.getByText("Đã kết nối", { exact: true })).toBeVisible(),
    ),
  );
}

export async function seesColor(page: Page, channel: "red" | "green") {
  const screen = page.getByLabel("Màn hình chia sẻ").locator("video");
  await expect(screen).toBeVisible();
  await expect
    .poll(() =>
      screen.evaluate((node, channel) => {
        const video = node as HTMLVideoElement;
        if (!video.videoWidth) return false;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(video, 0, 0, 1, 1);
        const [red, green] = ctx.getImageData(0, 0, 1, 1).data;
        return channel === "red"
          ? red > 170 && green < 60
          : green > 170 && red < 60;
      }, channel),
    )
    .toBe(true);
}
