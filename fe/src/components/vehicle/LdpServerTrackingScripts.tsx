import React from "react";
import ServerTrackingNodes from "@/components/shared/ServerTrackingNodes";
import {
  htmlContainsFbPixelId,
  htmlContainsGtagConfig,
  htmlContainsGtagScript,
  htmlContainsGtmId,
  htmlContainsTikTokPixelId,
} from "@/lib/trackingHtml";

export interface ServerSalesTrackingConfig {
  google_ads_id?: string;
  google_ads_form_label?: string;
  google_ads_call_label?: string;
  google_ads_zalo_label?: string;
  gtm_id?: string;
  facebook_pixel_id?: string;
  tiktok_pixel_id?: string;
  inject_head?: string;
  inject_body_start?: string;
  inject_body_end?: string;
}

function parseServerTrackingConfig(
  raw?: ServerSalesTrackingConfig | string | null
): ServerSalesTrackingConfig {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") {
    return raw;
  }
  return {};
}

export interface LdpServerTrackingScriptsProps {
  salesConsultant?: {
    id?: number | string;
    tracking_config?: ServerSalesTrackingConfig | string | null;
  } | null;
}

/**
 * Server Component that emits per-Sale LDP tracking tags directly into the
 * initial SSR HTML so Google Ads Tag Verification, Google Tag Assistant,
 * and ad platform crawlers immediately detect them without waiting for client
 * React hydration.
 */
export default function LdpServerTrackingScripts({
  salesConsultant,
}: LdpServerTrackingScriptsProps) {
  if (!salesConsultant?.tracking_config) return null;

  const config = parseServerTrackingConfig(salesConsultant.tracking_config);
  const saleIdAttr =
    salesConsultant.id !== undefined && salesConsultant.id !== null
      ? String(salesConsultant.id)
      : undefined;

  const customAllHtml = [
    config.inject_head || "",
    config.inject_body_start || "",
    config.inject_body_end || "",
  ].join("\n");

  const googleAdsId = config.google_ads_id?.trim() || "";
  const gtmId = config.gtm_id?.trim() || "";
  const fbPixelId = config.facebook_pixel_id?.trim() || "";
  const tiktokPixelId = config.tiktok_pixel_id?.trim() || "";

  const shouldEmitGtagExternal =
    Boolean(googleAdsId) && !htmlContainsGtagScript(customAllHtml, googleAdsId);
  const shouldEmitGtagConfig =
    Boolean(googleAdsId) && !htmlContainsGtagConfig(customAllHtml, googleAdsId);

  const shouldEmitGtm =
    Boolean(gtmId) && !htmlContainsGtmId(customAllHtml, gtmId);
  const shouldEmitFb =
    Boolean(fbPixelId) && !htmlContainsFbPixelId(customAllHtml, fbPixelId);
  const shouldEmitTikTok =
    Boolean(tiktokPixelId) && !htmlContainsTikTokPixelId(customAllHtml, tiktokPixelId);

  const encodedGoogleAdsId = googleAdsId ? encodeURIComponent(googleAdsId) : "";
  const encodedGtmId = gtmId ? encodeURIComponent(gtmId) : "";

  return (
    <>
      {/* 1. Google Ads Tag (Section 1) — SSR emitted & uses `arguments` (required by gtag.js) */}
      {shouldEmitGtagExternal && (
        <script
          async
          src={`https://www.googletagmanager.com/gtag/js?id=${encodedGoogleAdsId}`}
          data-ldp-ssr-tracking="google-ads"
          data-ldp-ssr-id={googleAdsId}
          data-ldp-ssr-sale-id={saleIdAttr}
          suppressHydrationWarning
        />
      )}
      {shouldEmitGtagConfig && (
        <script
          data-ldp-ssr-tracking="google-ads-config"
          data-ldp-ssr-id={googleAdsId}
          data-ldp-ssr-sale-id={saleIdAttr}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              if (typeof window.gtag !== "function") {
                window.gtag = function(){window.dataLayer.push(arguments);};
                window.gtag("js", new Date());
              }
              window.gtag("config", ${JSON.stringify(googleAdsId)});
            `.trim(),
          }}
        />
      )}

      {/* 2. Google Tag Manager (Section 2) */}
      {shouldEmitGtm && (
        <>
          <script
            data-ldp-ssr-tracking="gtm"
            data-ldp-ssr-id={gtmId}
            data-ldp-ssr-sale-id={saleIdAttr}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{
              __html: `
                (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
                new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
                j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
                'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
                })(window,document,'script','dataLayer',${JSON.stringify(gtmId)});
              `.trim(),
            }}
          />
          <noscript
            data-ldp-ssr-tracking="gtm-noscript"
            data-ldp-ssr-id={gtmId}
            data-ldp-ssr-sale-id={saleIdAttr}
            suppressHydrationWarning
            dangerouslySetInnerHTML={{
              __html: `<iframe src="https://www.googletagmanager.com/ns.html?id=${encodedGtmId}" height="0" width="0" style="display:none;visibility:hidden"></iframe>`,
            }}
          />
        </>
      )}

      {/* 3. Facebook / Meta Pixel (Section 2) */}
      {shouldEmitFb && (
        <script
          data-ldp-ssr-tracking="fb-pixel"
          data-ldp-ssr-id={fbPixelId}
          data-ldp-ssr-sale-id={saleIdAttr}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
              !function(f,b,e,v,n,t,s)
              {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
              n.callMethod.apply(n,arguments):n.queue.push(arguments)};
              if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
              n.queue=[];t=b.createElement(e);t.async=!0;
              t.src=v;s=b.getElementsByTagName(e)[0];
              s.parentNode.insertBefore(t,s)}(window, document,'script',
              'https://connect.facebook.net/en_US/fbevents.js');
              fbq('init', ${JSON.stringify(fbPixelId)});
              fbq('track', 'PageView');
            `.trim(),
          }}
        />
      )}

      {/* 4. TikTok Pixel (Section 2) */}
      {shouldEmitTikTok && (
        <script
          data-ldp-ssr-tracking="tiktok-pixel"
          data-ldp-ssr-id={tiktokPixelId}
          data-ldp-ssr-sale-id={saleIdAttr}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `
              !function (w, d, t) {
                w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];
                ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];
                ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};
                for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);
                ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};
                ttq.load=function(e,n){var i="https://analytics.tiktok.com/i18n/pixel/events.js";
                ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=i;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};
                var o=document.createElement("script");o.type="text/javascript";o.async=!0;o.src=i+"?sdkid="+encodeURIComponent(e)+"&lib="+t;
                var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};
                ttq.load(${JSON.stringify(tiktokPixelId)});
                ttq.page();
              }(window, document, 'ttq');
            `.trim(),
          }}
        />
      )}

      {/* 5. Custom Head / Body Start / Body End HTML & Scripts (Section 3) */}
      <ServerTrackingNodes
        html={config.inject_head}
        placement="body"
        marker="head"
        saleId={saleIdAttr}
      />
      <ServerTrackingNodes
        html={config.inject_body_start}
        placement="body"
        marker="body-start"
        saleId={saleIdAttr}
      />
      <ServerTrackingNodes
        html={config.inject_body_end}
        placement="body"
        marker="body-end"
        saleId={saleIdAttr}
      />
    </>
  );
}
