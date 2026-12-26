// The catalog with the full Shader check (GLSL parsed by @shaderfrog/glsl-parser): for ui_check and
// verify on the server side. The browser compiles with ./index; the 3d chunk runs these checks itself.
import { compile as compileWith, type Catalog, type Value } from "@genui/lang";
import { CATALOG } from "./index";
import { compileFixed } from "./fixes";
import { sceneErrors } from "./three/scene";
import { checkShader } from "./three/glsl-check";
import { MAX_TEXTURES } from "./three/glsl";
import { shaderErrors, shaderInputNames, shaderPasses } from "./three/shader-args";

/** Scene and Shader problems the params can't express, short of parsing GLSL. */
export function checkProps(type: string, props: Readonly<Record<string, Value>>): readonly string[] {
  if (type === "Scene") return sceneErrors(props, 0);
  if (type === "Shader") return shaderErrors(props);
  return [];
}

/** GLSL problems in a Shader's passes; [] for other components. */
export function glslErrors(type: string, props: Readonly<Record<string, Value>>): readonly string[] {
  if (type !== "Shader") return [];
  const textures = Array.isArray(props.textures) ? Math.min(MAX_TEXTURES, props.textures.length) : 0;
  return checkShader(shaderPasses(props), shaderInputNames(props), textures);
}

export function strictCheckProps(type: string, props: Readonly<Record<string, Value>>): readonly string[] {
  const light = checkProps(type, props);
  return light.length > 0 ? light : glslErrors(type, props);
}

export const STRICT_CATALOG: Catalog = { ...CATALOG, checkProps: strictCheckProps };

/** The server's compile: the render-time fixes applied, as the browser applies them to a failing block. */
export function compile(source: string): ReturnType<typeof compileWith> {
  return compileFixed(source, STRICT_CATALOG);
}
