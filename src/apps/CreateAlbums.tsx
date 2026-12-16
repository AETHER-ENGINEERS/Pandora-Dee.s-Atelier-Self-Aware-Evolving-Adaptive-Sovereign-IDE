import { useMemo, useState } from "react";
import { ArrowLeft, FolderOpen } from "lucide-react";
import { useDesk } from "../lib/store.ts";
import { groupAlbums, type MadePic } from "../lib/pictureAlbums.ts";

/**
 * Create → Gallery → Albums: made pictures by album (one per batch, named from the date and prompt, or the album
 * asked for in Imagine: src/lib/pictureAlbums.ts). Open an album to see its pictures; each opens like any in the
 * Gallery.
 */
export function Albums({ pics, raw, onOpen, onMenu }: { pics: MadePic[]; raw: (p: string) => string; onOpen: (p: string) => void; onMenu: (e: React.MouseEvent, p: string) => void }) {
  const root = useDesk((s) => s.media.pictureFolder) || "pictures/made";
  const albums = useMemo(() => groupAlbums(pics, root), [pics, root]);
  const [open, setOpen] = useState("");
  const album = albums.find((a) => a.folder === open);
  if (!albums.length) return <div className="empty">Made pictures gather here in albums, one for each batch. Make some in Imagine.</div>;
  if (album)
    return (
      <>
        <div className="toolbar">
          <button className="btn small" onClick={() => setOpen("")}>
            <ArrowLeft size={14} /> Albums
          </button>
          <span className="grow small" title={album.folder}>
            {album.name} · {album.pics.length} picture{album.pics.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="gallery-grid">
          {album.pics.map((p) => (
            <button key={p.path} className="gallery-item" title={p.path} onDoubleClick={() => onOpen(p.path)} onKeyDown={(e) => e.key === "Enter" && onOpen(p.path)} onContextMenu={(e) => onMenu(e, p.path)}>
              <img src={raw(p.path)} alt="" loading="lazy" decoding="async" />
              <span className="gallery-name small">{p.path.split("/").pop()}</span>
            </button>
          ))}
        </div>
      </>
    );
  return (
    <div className="gallery-grid">
      {albums.map((a) => (
        <button key={a.folder} className="gallery-item" title={a.folder} onClick={() => setOpen(a.folder)}>
          {a.pics[0] ? <img src={raw(a.pics[0].path)} alt="" loading="lazy" decoding="async" /> : <FolderOpen size={34} />}
          <span className="gallery-name small">
            {a.name} · {a.pics.length}
          </span>
        </button>
      ))}
    </div>
  );
}
