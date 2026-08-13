import { expect, test } from "@wabou/test";

test("Wayland close-to-tray releases and recreates the native surface", async ({
  window,
}) => {
  await window.nativeClose(1, "wayland");
  expect(window.state(1)?.presence).toBe("surface-released");
  expect(window.state(1)?.surfaceGeneration).toBe(1);

  await window.show(1);
  expect(window.state(1)?.presence).toBe("visible");
  expect(window.state(1)?.surfaceGeneration).toBe(2);
});

test("semantic locator clicks through native pointer routing", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
});
