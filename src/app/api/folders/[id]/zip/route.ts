import { NextRequest } from "next/server";
import { downloadZip } from "client-zip";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, notFound, unauthorized } from "@/lib/session";
import { userCanAccessFile } from "@/lib/file-access";
import { parseResourceLinks, resourceLinkLabel } from "@/lib/resource-links";
import { openStoredFileStream } from "@/lib/ai-document";

// Le ZIP est envoyé pendant qu'il se construit : la fonction vit tant que le navigateur télécharge.
export const maxDuration = 60;

type RouteContext = {
  params: Promise<{ id: string }>;
};

type ZipEntry =
  | { name: string; lastModified: Date }
  | { name: string; lastModified: Date; input: ReadableStream<Uint8Array> | string };

/** Nom utilisable dans une archive (Windows compris) : ni séparateurs, ni caractères interdits, ni « .. ». */
function safeName(raw: string, fallback: string) {
  const cleaned = raw
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
    .replace(/[. ]+$/, "")
    .trim();
  return cleaned && cleaned !== "." && cleaned !== ".." ? cleaned.slice(0, 180) : fallback;
}

function extensionOf(filePath: string) {
  const match = /\.([a-z0-9]{1,8})(?:[?#]|$)/i.exec(filePath);
  return match ? `.${match[1].toLowerCase()}` : "";
}

/** Noms uniques par dossier de l'archive : « cours.pdf », « cours (2).pdf »… */
function createNamer() {
  const taken = new Map<string, Set<string>>();
  return (dir: string, name: string) => {
    const used = taken.get(dir) ?? new Set<string>();
    taken.set(dir, used);
    const dot = name.lastIndexOf(".");
    const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
    let candidate = name;
    for (let n = 2; used.has(candidate.toLowerCase()); n += 1) candidate = `${base} (${n})${ext}`;
    used.add(candidate.toLowerCase());
    return `${dir}${candidate}`;
  };
}

/** Télécharge un dossier, ses sous-dossiers et leurs fichiers dans une archive ZIP. */
export async function GET(request: NextRequest, context: RouteContext) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await context.params;

  const folders = await prisma.category.findMany({
    where: { userId: user.id },
    select: { id: true, name: true, parentId: true, updatedAt: true },
  });
  const root = folders.find((folder) => folder.id === id);
  if (!root) return notFound("Dossier introuvable");
  // Vérification préalable (?check=1) : l'explorateur s'assure que le ZIP est possible avant de le télécharger
  if (request.nextUrl.searchParams.has("check")) return new Response(null, { status: 204 });

  const childrenOf = new Map<string, typeof folders>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const list = childrenOf.get(folder.parentId) ?? [];
    list.push(folder);
    childrenOf.set(folder.parentId, list);
  }

  // Chemin de chaque dossier dans l'archive (« Racine/Sous-dossier/ »), protégé contre les cycles
  const uniquePath = createNamer();
  const rootName = safeName(root.name, "dossier");
  const dirOf = new Map<string, string>([[root.id, `${rootName}/`]]);
  const entries: ZipEntry[] = [{ name: `${rootName}/`, lastModified: root.updatedAt }];
  const queue = [root.id];
  while (queue.length) {
    const parentId = queue.shift()!;
    for (const child of childrenOf.get(parentId) ?? []) {
      if (dirOf.has(child.id)) continue;
      const dir = `${uniquePath(dirOf.get(parentId)!, safeName(child.name, "dossier"))}/`;
      dirOf.set(child.id, dir);
      entries.push({ name: dir, lastModified: child.updatedAt });
      queue.push(child.id);
    }
  }

  const resources = await prisma.resource.findMany({
    where: { userId: user.id, categoryId: { in: [...dirOf.keys()] } },
    select: { title: true, type: true, url: true, links: true, filePath: true, fileName: true, categoryId: true, updatedAt: true },
    orderBy: { title: "asc" },
  });

  const files: { name: string; filePath: string; lastModified: Date }[] = [];
  for (const resource of resources) {
    const dir = dirOf.get(resource.categoryId!)!;
    if (resource.type === "FILE" && resource.filePath) {
      const name = resource.fileName || `${resource.title}${extensionOf(resource.filePath)}`;
      files.push({
        name: uniquePath(dir, safeName(name, "fichier")),
        filePath: resource.filePath,
        lastModified: resource.updatedAt,
      });
    } else if (resource.url) {
      // Les liens deviennent des raccourcis Internet, ouvrables d'un double-clic
      entries.push({
        name: uniquePath(dir, `${safeName(resource.title, "lien")}.url`),
        lastModified: resource.updatedAt,
        input: `[InternetShortcut]\r\nURL=${resource.url.replace(/[\r\n]/g, "")}\r\n`,
      });
    }
    // Liens supplémentaires : un raccourci chacun, « Titre - Nom du lien.url »
    for (const link of parseResourceLinks(resource.links)) {
      entries.push({
        name: uniquePath(dir, `${safeName(`${resource.title} - ${resourceLinkLabel(link)}`, "lien")}.url`),
        lastModified: resource.updatedAt,
        input: `[InternetShortcut]\r\nURL=${link.url.replace(/[\r\n]/g, "")}\r\n`,
      });
    }
  }

  async function* zipEntries(): AsyncGenerator<ZipEntry> {
    yield* entries;
    const missing: string[] = [];
    // Chaque fichier n'est ouvert qu'au moment de l'écrire : un seul flux ouvert à la fois
    for (const file of files) {
      let input: ReadableStream<Uint8Array> | null = null;
      try {
        if (await userCanAccessFile(user!.id, file.filePath)) input = await openStoredFileStream(file.filePath);
      } catch (error) {
        console.error("[folder-zip] Lecture impossible :", file.filePath, error);
      }
      if (input) yield { name: file.name, lastModified: file.lastModified, input };
      else missing.push(file.name);
    }
    if (missing.length) {
      yield {
        name: `${rootName}/_fichiers_introuvables.txt`,
        lastModified: new Date(),
        input: `Ces fichiers n'ont pas pu être lus sur le stockage :\r\n\r\n${missing.join("\r\n")}\r\n`,
      };
    }
  }

  const zip = downloadZip(zipEntries());
  const asciiName = `${rootName}.zip`.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "_");
  return new Response(zip.body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(`${rootName}.zip`)}`,
      "Cache-Control": "no-store",
    },
  });
}
