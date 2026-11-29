import { test, expect } from "@playwright/test";

test.describe("Arabic Driver Handover Confirmation", () => {
  test.beforeEach(async ({ page }) => {
    const driver = {
      id: "20",
      name: "رشيد بنعلي",
      email: "backup.driver@example.test",
      role: "driver",
      status: "active",
      schoolId: "1",
    };

    await page.addInitScript((account) => {
      localStorage.setItem("token", "synthetic-driver-token");
      localStorage.setItem("auth_user", JSON.stringify(account));
      localStorage.setItem("app-lang", "ar");
    }, driver);

    await page.route("**/*", (route) =>
      new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort()
    );
  });

  test("matching count confirms handover and loads active trip", async ({ page }) => {
    let confirmedPayload = null;
    let handoverPending = true;

    await page.route(/^http:\/\/127\.0\.0\.1:5176\/api\//, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/api", "");
      const method = request.method();

      if (path === "/me") {
        return route.fulfill({ json: { user: { id: "20", name: "رشيد بنعلي", role: "driver", status: "active", schoolId: "1" } } });
      }
      if (path === "/firebase-token") {
        return route.fulfill({ status: 503, json: { message: "Firebase mocked" } });
      }
      if (path === "/driver/dashboard" && method === "GET") {
        return route.fulfill({
          json: {
            bus: handoverPending
              ? null
              : { id: "3", name: "Bus 03", routeName: "Route 3", tripStatus: "in_progress", activeTripId: "77" },
            pendingHandover: handoverPending
              ? {
                  id: "55",
                  tripId: "77",
                  busName: "Bus 03",
                  routeName: "Route 3",
                  tripType: "aller",
                  reason: "عطل في الحافلة",
                  expectedMountedCount: 2,
                  expectedStudents: [
                    { id: "101", name: "سلمى التازي" },
                    { id: "102", name: "عمر الإدريسي" },
                  ],
                }
              : null,
            students: handoverPending
              ? {}
              : {
                  101: { id: "101", name: "سلمى التازي", address: "الرباط", status: "mounted" },
                  102: { id: "102", name: "عمر الإدريسي", address: "الرباط", status: "mounted" },
                },
            notifications: [],
          },
        });
      }
      if (path === "/driver/handovers/55/confirm" && method === "POST") {
        confirmedPayload = request.postDataJSON();
        handoverPending = false;
        return route.fulfill({ json: { handover: { id: "55", status: "completed" } } });
      }
      return route.fulfill({ json: {} });
    });

    await page.goto("/driver");
    await expect(page.getByText("تم تكليفك باستلام رحلة")).toBeVisible();
    await expect(page.getByText("النظام يسجل 2 أطفال على متن الحافلة")).toBeVisible();

    await page.getByRole("button", { name: /تأكيد: 2 أطفال/ }).click();
    await expect.poll(() => confirmedPayload).toEqual({
      confirmedStudentIds: [101, 102],
      extraCount: 0,
    });
  });

  test("mismatch flow lets driver select present students by name", async ({ page }) => {
    let mismatchPayload = null;

    await page.route(/^http:\/\/127\.0\.0\.1:5176\/api\//, async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/api", "");
      const method = request.method();

      if (path === "/me") {
        return route.fulfill({ json: { user: { id: "20", name: "رشيد بنعلي", role: "driver", status: "active", schoolId: "1" } } });
      }
      if (path === "/firebase-token") {
        return route.fulfill({ status: 503, json: { message: "Firebase mocked" } });
      }
      if (path === "/driver/dashboard" && method === "GET") {
        return route.fulfill({
          json: {
            bus: null,
            pendingHandover: {
              id: "55",
              tripId: "77",
              busName: "Bus 03",
              routeName: "Route 3",
              tripType: "aller",
              reason: "عطل في الحافلة",
              expectedMountedCount: 2,
              expectedStudents: [
                { id: "101", name: "سلمى التازي" },
                { id: "102", name: "عمر الإدريسي" },
              ],
            },
            students: {},
            notifications: [],
          },
        });
      }
      if (path === "/driver/handovers/55/confirm" && method === "POST") {
        mismatchPayload = request.postDataJSON();
        return route.fulfill({
          status: 422,
          json: { message: "Student list mismatch.", status: "mismatch_frozen", unaccountedStudentIds: ["101"] },
        });
      }
      return route.fulfill({ json: {} });
    });

    await page.goto("/driver");
    await page.getByRole("button", { name: "العدد مختلف" }).click();
    await expect(page.getByText("حدد أسماء الأطفال الموجودين معك:")).toBeVisible();

    await page.getByLabel("سلمى التازي").uncheck();
    await page.getByRole("button", { name: "إبلاغ الإدارة بالاختلاف" }).click();

    await expect.poll(() => mismatchPayload).toEqual({
      confirmedStudentIds: [102],
      extraCount: 0,
    });
  });
});
