// Keep the repository installer and the CLI's managed skill byte-identical.
import { writeFileSync } from "node:fs";
import { SKILL_MD, SKILL_TRAITS_MD } from "../src/core/skill.ts";

writeFileSync("skills/tonedial/SKILL.md", SKILL_MD);
writeFileSync("skills/tonedial/references/traits.md", SKILL_TRAITS_MD);
