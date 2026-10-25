// Root config covers repo scripts; each workspace package has its own config.
import { base } from "@indisoftpro/config/eslint";
export default [...base, { ignores: ["apps/**", "packages/**", "docs/**"] }];
