// The Theatre's tiles: a show or season's folder, and one video's card. Used by src/apps/Theater.tsx.

import { Film, Folder, FolderOpen, Star } from "lucide-react";
import { leftOff, lengthText, sizeText, thumbUrl, type Video } from "../../lib/theater.ts";
import { openMenu, type MenuItem } from "../../ui/ContextMenu.tsx";

/** A show or a season: a folder of videos, with a picture from the first that has one, and how many it holds. */
export function FolderTile({ name, hint, videos, onOpen, menu }: { name: string; hint?: string; videos: Video[]; onOpen: () => void; menu: () => MenuItem[] }) {
  const sample = videos.find((v) => v.thumb === 1);
  return (
    <button
      className="theater-card theater-folder"
      onClick={onOpen}
      onContextMenu={(e) => {
        const items = menu();
        if (items.length) openMenu(e, items);
      }}
      title={`${name}${hint ? ` · ${hint}` : ""} · ${videos.length} video${videos.length === 1 ? "" : "s"}`}
    >
      <span className="theater-thumb">
        {sample ? <img src={thumbUrl(sample.id)} alt="" loading="lazy" /> : <FolderOpen size={30} />}
        <span className="theater-len">
          {videos.length} video{videos.length === 1 ? "" : "s"}
        </span>
      </span>
      <span className="theater-name">
        <Folder size={12} /> {name}
        {hint ? <span className="faint small"> · {hint}</span> : null}
      </span>
    </button>
  );
}

export function Card({ v, onPlay, menu }: { v: Video; onPlay: () => void; menu: () => MenuItem[] }) {
  const at = leftOff(v.id);
  return (
    <button
      className="theater-card"
      onClick={onPlay}
      onContextMenu={(e) => {
        const items = menu();
        if (items.length) openMenu(e, items);
      }}
      title={`${v.name} · ${v.link ? `YouTube${v.author ? `, ${v.author}` : ""}` : sizeText(v.size)}${v.shelf ? ` · ${v.shelf}` : ""}`}>
      <span className="theater-thumb">
        {v.thumb === 1 ? <img src={thumbUrl(v.id)} alt="" loading="lazy" /> : <Film size={30} />}
        {v.seconds ? <span className="theater-len">{lengthText(v.seconds)}</span> : null}
        {v.fav ? <Star className="theater-fav" size={15} fill="currentColor" /> : null}
        {at && v.seconds ? <span className="theater-progress" style={{ width: `${Math.min(100, (at / v.seconds) * 100)}%` }} /> : null}
      </span>
      <span className="theater-name">{v.name}</span>
    </button>
  );
}
