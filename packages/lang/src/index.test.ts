import { expect, it } from "vitest";
import { LANG } from "./index";

it("claims the ui fence", () => expect(LANG).toBe("ui"));
