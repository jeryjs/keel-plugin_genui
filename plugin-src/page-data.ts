// What the Plugin page shows, built on the server from the catalog and the
// embedded gallery so the client bundle carries neither (op "gallery").
import { COMPONENTS, componentSignature, type ComponentName } from "@genui/catalog";
import { DATA_SOURCES } from "@genui/lang";

export interface GalleryComponent {
  readonly name: string;
  readonly group: string;
  /** `Sig: summary`, as the reference lists it. */
  readonly signature: string;
  /** Example names (gallery file names) for this component. */
  readonly examples: readonly string[];
}

export interface GalleryData {
  readonly groups: readonly string[];
  readonly components: readonly GalleryComponent[];
  /** Example name → source. */
  readonly examples: Readonly<Record<string, string>>;
}

/** Page groups in display order; App is the ```app examples (gallery/apps). */
export const PAGE_GROUPS = ["Layout", "Content", "Data", "Inputs", "Widgets", "Dev", "Manage", "Evidence", "Project", "Media", "3D", "App"] as const;

/** Examples whose file name is not `<Component>` or `<Component>-variant`. */
const EXTRA: Readonly<Record<string, string>> = { Hello: "Card" };

export function galleryData(gallery: Readonly<Record<string, string>>, apps: Readonly<Record<string, string>> = {}): GalleryData {
  const names = Object.keys(COMPONENTS) as ComponentName[];
  const files = Object.keys(gallery).sort();
  const owner = (file: string): string | undefined => {
    const base = file.split("-")[0]!;
    if (base in COMPONENTS || base in DATA_SOURCES) return base;
    return EXTRA[base];
  };
  const components: GalleryComponent[] = names.map((name) => ({
    name,
    group: COMPONENTS[name].group,
    signature: componentSignature(name),
    examples: files.filter((f) => owner(f) === name),
  }));
  for (const [name, spec] of Object.entries(DATA_SOURCES)) {
    components.push({ name, group: "Data", signature: spec.signature + ": " + spec.summary, examples: files.filter((f) => owner(f) === name) });
  }
  const appNames = Object.keys(apps).sort();
  if (appNames.length > 0) components.push({ name: "App", group: "App", signature: "```app fence: a full HTML document in a sandboxed iframe", examples: appNames.map((n) => "app:" + n) });
  const examples: Record<string, string> = { ...gallery };
  for (const n of appNames) examples["app:" + n] = apps[n]!;
  const order = (g: string) => PAGE_GROUPS.indexOf(g as (typeof PAGE_GROUPS)[number]);
  components.sort((a, b) => order(a.group) - order(b.group) || a.name.localeCompare(b.name));
  return { groups: PAGE_GROUPS.filter((g) => components.some((c) => c.group === g)), components, examples };
}
