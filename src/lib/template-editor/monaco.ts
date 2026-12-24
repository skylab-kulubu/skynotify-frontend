import { loader } from "@monaco-editor/react";
import monacoPackage from "monaco-editor/package.json";

/**
 * Where the code editor loads Monaco from: the panel's own copy of the
 * monaco-editor package's AMD build (scripts/build-editor-assets.ts), under a
 * path named by its version, so the files can be cached for good and a new
 * version is a new address.
 */
const MONACO_VS_PATH = `/monaco/${monacoPackage.version}/vs`;

/**
 * Tells the code editor where Monaco is, on Notify's own site. The module the
 * admin panel loads has module/src/monaco.ts in place of this file, with
 * Monaco in the build.
 */
export function prepareMonaco(): void {
  loader.config({ paths: { vs: MONACO_VS_PATH } });
}
