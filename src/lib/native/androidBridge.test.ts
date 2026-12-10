import { describe, expect, it } from "vitest";
import { extractSharedHttpsUrl } from "./androidBridge";

describe("Android Share-Sheet URL Sanitisation", () => {
  it("extracts https:// recipe URLs from shared social/browser text", () => {
    const shared = "Check out this vegan udon recipe! https://www.bbcgoodfood.com/recipes/crispy-tofu-udon.";
    expect(extractSharedHttpsUrl(shared)).toBe("https://www.bbcgoodfood.com/recipes/crispy-tofu-udon");
  });

  it("rejects insecure http:// and non-https schemes", () => {
    expect(extractSharedHttpsUrl("http://insecure.example.com/recipe")).toBeNull();
    expect(extractSharedHttpsUrl("javascript:alert(1)")).toBeNull();
    expect(extractSharedHttpsUrl("no url here just text")).toBeNull();
  });
});
