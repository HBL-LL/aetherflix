import { forwardRef } from "react";
import DOMPurify from "dompurify";
import { sanitizeIframeSrc } from "../utils/sanitizeUrl";

const IFRAME_ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";

// The web build installs a window.electron polyfill, so check for the real bridge.
const isDesktop = () => !!window.electron && !window.electron._isWebPolyfill;

/**
 * Embedded player. On desktop it is a <webview> in its own session
 * (persist:player / persist:trailer), which is where index.js blocks ads and
 * popups, captures streams and applies site tweaks. An <iframe> would run in
 * the main window's session and get none of that. Web and TV builds have no
 * session control, so they use a plain <iframe>.
 */
const PlayerFrame = forwardRef(function PlayerFrame(
  { src, partition, useragent, sandbox, style, onLoad, ...iframeProps },
  ref,
) {
  const safeSrc = DOMPurify.sanitize(sanitizeIframeSrc(src));
  if (isDesktop()) {
    return (
      <webview
        ref={ref}
        src={safeSrc}
        partition={partition}
        useragent={useragent}
        allowpopups="false"
        sandbox={sandbox}
        style={style}
      />
    );
  }
  return (
    <iframe
      ref={ref}
      src={safeSrc}
      allow={IFRAME_ALLOW}
      allowFullScreen
      sandbox={sandbox}
      style={style}
      onLoad={onLoad}
      {...iframeProps}
    />
  );
});

export default PlayerFrame;
