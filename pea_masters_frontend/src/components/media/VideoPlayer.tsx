import { useT } from "@/lib/i18n"
import { useState } from "react"
import { ExternalLink, Play } from "lucide-react"
import { videoSource } from "@/lib/video"
import "./video-player.css"

/**
 * Plays a video from around the web on the page. Nothing is loaded from the video site until the viewer presses
 * play (no tracking just for opening a profile); links to sites that can't be embedded open in a new tab instead.
 */
export function VideoPlayer({ url, title }: { url: string; title: string }) {
  const t = useT()
  const source = videoSource(url)
  const [playing, setPlaying] = useState(false)
  if (!source) return null

  if (source.kind === "link") return (
    <a className="video-link" href={source.watchUrl} target="_blank" rel="noopener noreferrer">
      <ExternalLink aria-hidden="true" />{t("Watch on {site}", { site: source.provider })}
    </a>
  )

  return (
    <figure className="video-player">
      {playing ? (
        source.kind === "embed" ? (
          <iframe
            src={`${source.embedUrl}${source.embedUrl.includes("?") ? "&" : "?"}autoplay=1`}
            title={`${title} (${source.provider})`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <video src={source.fileUrl} controls autoPlay preload="metadata" aria-label={title} />
        )
      ) : (
        <button type="button" className="video-poster" onClick={() => setPlaying(true)}>
          {/* Its name starts with what's written on it, then says which video: "Play · loads from YouTube “Title”" */}
          <span className="video-play" aria-hidden="true"><Play /></span>
          <span className="video-poster-text">{source.kind === "embed" ? t("Play · loads from {site}", { site: source.provider }) : t("Play video")}</span>
          <span className="sr-only"> “{title}”</span>
        </button>
      )}
      <figcaption>
        <a href={source.watchUrl} target="_blank" rel="noopener noreferrer">{t("Open on {site}", { site: source.provider })}<ExternalLink aria-hidden="true" /></a>
      </figcaption>
    </figure>
  )
}
