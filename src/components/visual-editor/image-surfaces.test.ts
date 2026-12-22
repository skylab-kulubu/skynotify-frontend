import assert from "node:assert/strict";
import { it } from "node:test";
import { colors, darkColors } from "../../../emails/theme";
import { IMAGE_SURFACES } from "./image-surfaces";

it("shows an image on the mail's own card colours", () => {
  assert.deepEqual(
    IMAGE_SURFACES.map(({ background }) => background),
    [colors.cardBg, darkColors.cardBg],
  );
});
