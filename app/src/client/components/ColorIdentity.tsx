import type { Color } from "@cp/shared";
import { ManaCost } from "./ManaCost";

export function ColorIdentity({ colors }: { colors: Color[] }) {
  return <ManaCost cost={colors.length ? colors.map((c) => `{${c}}`).join("") : "{C}"} size={14} />;
}
