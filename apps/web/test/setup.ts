import * as matchers from "@testing-library/jest-dom/matchers";
import { expect } from "vitest";

// registered explicitly so it works whether the tests run from the repo root (all projects) or from apps/web
expect.extend(matchers);
