import React from "react";
import { isHeadSafeNode, parseTrackingHtml, type TrackingHtmlNode } from "@/lib/trackingHtml";

export interface ServerTrackingNodesProps {
  html?: string | null;
  /**
   * - `"head"`: renders only `<head>`-safe nodes (`<script>`, `<meta>`, `<link>`, `<style>`, safe `<noscript>`).
   * - `"head-fallback-body"`: renders nodes from `inject_head` that are NOT safe inside `<head>` (e.g. `<noscript><img .../></noscript>`), safely inside `<body>`.
   * - `"body"`: renders all parsed nodes inside `<body>`.
   */
  placement: "head" | "head-fallback-body" | "body";
  marker: string;
  saleId?: string | number | null;
}

function renderNode(
  node: TrackingHtmlNode,
  index: number,
  marker: string,
  saleIdAttr?: string
): React.ReactNode {
  const key = `${marker}-${index}`;

  if (node.tag === "script") {
    const hasSrc = typeof node.attrs.src === "string" && node.attrs.src.trim().length > 0;
    const inlineCode = node.content.trim();
    const scriptProps = node.attrs as unknown as React.ScriptHTMLAttributes<HTMLScriptElement>;

    if (hasSrc && !inlineCode) {
      return (
        <script
          key={key}
          suppressHydrationWarning
          {...scriptProps}
          data-ldp-ssr-tracking={marker}
          data-ldp-ssr-sale-id={saleIdAttr}
        />
      );
    }

    return (
      <script
        key={key}
        suppressHydrationWarning
        {...scriptProps}
        data-ldp-ssr-tracking={marker}
        data-ldp-ssr-sale-id={saleIdAttr}
        dangerouslySetInnerHTML={{ __html: node.content }}
      />
    );
  }

  if (node.tag === "meta") {
    const metaProps = node.attrs as unknown as React.MetaHTMLAttributes<HTMLMetaElement>;
    return (
      <meta
        key={key}
        {...metaProps}
        data-ldp-ssr-tracking={marker}
        data-ldp-ssr-sale-id={saleIdAttr}
      />
    );
  }

  if (node.tag === "link") {
    const linkProps = node.attrs as unknown as React.LinkHTMLAttributes<HTMLLinkElement>;
    return (
      <link
        key={key}
        {...linkProps}
        data-ldp-ssr-tracking={marker}
        data-ldp-ssr-sale-id={saleIdAttr}
      />
    );
  }

  if (node.tag === "style") {
    const styleProps = node.attrs as unknown as React.StyleHTMLAttributes<HTMLStyleElement>;
    return (
      <style
        key={key}
        suppressHydrationWarning
        {...styleProps}
        data-ldp-ssr-tracking={marker}
        data-ldp-ssr-sale-id={saleIdAttr}
        dangerouslySetInnerHTML={{ __html: node.content }}
      />
    );
  }

  if (node.tag === "noscript") {
    const noscriptProps = node.attrs as unknown as React.HTMLAttributes<HTMLElement>;
    return (
      <noscript
        key={key}
        suppressHydrationWarning
        {...noscriptProps}
        data-ldp-ssr-tracking={marker}
        data-ldp-ssr-sale-id={saleIdAttr}
        dangerouslySetInnerHTML={{ __html: node.content }}
      />
    );
  }

  // Generic body-only raw HTML element (e.g. hidden <img> / <iframe>)
  return (
    <div
      key={key}
      style={{ display: "none" }}
      suppressHydrationWarning
      data-ldp-ssr-tracking={marker}
      data-ldp-ssr-sale-id={saleIdAttr}
      dangerouslySetInnerHTML={{ __html: node.raw }}
    />
  );
}

export default function ServerTrackingNodes({
  html,
  placement,
  marker,
  saleId,
}: ServerTrackingNodesProps) {
  const nodes = parseTrackingHtml(html);
  if (nodes.length === 0) return null;

  const filtered = nodes.filter((node) => {
    if (placement === "head") return isHeadSafeNode(node);
    if (placement === "head-fallback-body") return !isHeadSafeNode(node);
    return true;
  });

  if (filtered.length === 0) return null;

  const saleIdAttr = saleId !== undefined && saleId !== null ? String(saleId) : undefined;

  return (
    <>
      {filtered.map((node, index) => renderNode(node, index, marker, saleIdAttr))}
    </>
  );
}
