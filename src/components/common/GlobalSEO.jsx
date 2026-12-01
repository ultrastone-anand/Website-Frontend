
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

const SITE_URL = "https://www.ultrastones.com";

const SEO_BACKEND =
  import.meta.env.VITE_SEO_URL ||
  "https://backend.ultrastones.com";

const MANAGED_ATTRIBUTES = [
  ["name", "description"],
  ["name", "robots"],
  ["property", "og:type"],
  ["property", "og:title"],
  ["property", "og:description"],
  ["property", "og:url"],
  ["property", "og:image"],
  ["name", "twitter:card"],
  ["name", "twitter:title"],
  ["name", "twitter:description"],
  ["name", "twitter:image"],
];

const GLOBAL_SCHEMA_TYPES = new Set([
  "Organization",
  "WebSite",
]);

// ============================================================
// SCHEMA HELPERS
// ============================================================

function getSchemaTypes(schema) {
  if (!schema || typeof schema !== "object") {
    return [];
  }

  if (Array.isArray(schema)) {
    return schema.flatMap(getSchemaTypes);
  }

  const rawTypes = Array.isArray(schema["@type"])
    ? schema["@type"]
    : schema["@type"]
      ? [schema["@type"]]
      : [];

  const types = rawTypes
    .filter((type) => typeof type === "string")
    .map((type) =>
      type.replace(/^https?:\/\/schema\.org\//, "")
    );

  if (Array.isArray(schema["@graph"])) {
    types.push(
      ...schema["@graph"].flatMap(getSchemaTypes)
    );
  }

  return [...new Set(types)];
}

function isGlobalSchema(schema) {
  const types = getSchemaTypes(schema);

  return (
    types.length > 0 &&
    types.every((type) =>
      GLOBAL_SCHEMA_TYPES.has(type)
    )
  );
}

function isHelmetManaged(element) {
  return (
    element.hasAttribute("data-rh") ||
    element.hasAttribute("data-react-helmet")
  );
}

function parseSchemaElement(element) {
  try {
    const parsed = JSON.parse(
      element.textContent || ""
    );

    return parsed &&
      typeof parsed === "object"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function stableSerialize(value) {
  if (Array.isArray(value)) {
    return (
      "[" +
      value.map(stableSerialize).join(",") +
      "]"
    );
  }

  if (value && typeof value === "object") {
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map(
          (key) =>
            JSON.stringify(key) +
            ":" +
            stableSerialize(value[key])
        )
        .join(",") +
      "}"
    );
  }

  return JSON.stringify(value);
}

// ============================================================
// EXTRACT SEO FROM BACKEND HTML
// ============================================================

function getMeta(head, attribute, name) {
  return (
    head
      .querySelector(
        `meta[${attribute}="${name}"]`
      )
      ?.getAttribute("content") || ""
  );
}

function extractSeo(html) {
  const documentObject =
    new DOMParser().parseFromString(
      html,
      "text/html"
    );

  const head = documentObject.head;

  const schemas = [];
  const seenSchemas = new Set();

  head
    .querySelectorAll(
      'script[type="application/ld+json"]'
    )
    .forEach((script) => {
      const parsed = parseSchemaElement(script);

      if (!parsed) return;

      // Global schemas already exist in index.html.
      if (isGlobalSchema(parsed)) {
        return;
      }

      const signature = stableSerialize(parsed);

      if (seenSchemas.has(signature)) {
        return;
      }

      seenSchemas.add(signature);
      schemas.push(parsed);
    });

  return {
    title:
      head.querySelector("title")?.textContent ||
      "",

    canonical:
      head
        .querySelector('link[rel="canonical"]')
        ?.getAttribute("href") || "",

    description: getMeta(
      head,
      "name",
      "description"
    ),

    robots: getMeta(
      head,
      "name",
      "robots"
    ),

    ogType: getMeta(
      head,
      "property",
      "og:type"
    ),

    ogTitle: getMeta(
      head,
      "property",
      "og:title"
    ),

    ogDescription: getMeta(
      head,
      "property",
      "og:description"
    ),

    ogUrl: getMeta(
      head,
      "property",
      "og:url"
    ),

    ogImage: getMeta(
      head,
      "property",
      "og:image"
    ),

    twitterCard: getMeta(
      head,
      "name",
      "twitter:card"
    ),

    twitterTitle: getMeta(
      head,
      "name",
      "twitter:title"
    ),

    twitterDescription: getMeta(
      head,
      "name",
      "twitter:description"
    ),

    twitterImage: getMeta(
      head,
      "name",
      "twitter:image"
    ),

    schemas,
  };
}

// ============================================================
// METADATA SYNCHRONIZATION
// ============================================================

function setMeta(attribute, name, value) {
  const selector =
    `meta[${attribute}="${name}"]`;

  const elements = [
    ...document.head.querySelectorAll(selector),
  ];

  if (!value) {
    elements.forEach((element) =>
      element.remove()
    );

    return;
  }

  const preferred =
    elements.find(isHelmetManaged) ||
    elements[0];

  const meta =
    preferred ||
    document.createElement("meta");

  meta.setAttribute(attribute, name);
  meta.setAttribute("content", value);

  if (!preferred) {
    meta.setAttribute(
      "data-ultra-global-seo",
      "true"
    );

    document.head.appendChild(meta);
  }

  elements.forEach((element) => {
    if (element !== meta) {
      element.remove();
    }
  });
}

function setCanonical(value) {
  const elements = [
    ...document.head.querySelectorAll(
      'link[rel~="canonical"]'
    ),
  ];

  const preferred =
    elements.find(isHelmetManaged) ||
    elements[0];

  const link =
    preferred ||
    document.createElement("link");

  link.setAttribute("rel", "canonical");
  link.setAttribute("href", value);

  if (!preferred) {
    link.setAttribute(
      "data-ultra-global-seo",
      "true"
    );

    document.head.appendChild(link);
  }

  elements.forEach((element) => {
    if (element !== link) {
      element.remove();
    }
  });
}

// ============================================================
// PAGE SCHEMA CLEANUP
// ============================================================

function removeManagedPageSchemas() {
  document.head
    .querySelectorAll(
      'script[type="application/ld+json"]'
    )
    .forEach((element) => {
      // Helmet controls its own script lifecycle.
      if (isHelmetManaged(element)) {
        return;
      }

      const parsed = parseSchemaElement(element);

      // Preserve global Organization and WebSite.
      if (parsed && isGlobalSchema(parsed)) {
        return;
      }

      const isServerPageSchema =
        element.getAttribute(
          "data-ultra-page-schema"
        ) === "true";

      const isGlobalPageSchema =
        element.getAttribute(
          "data-ultra-global-schema"
        ) === "true";

      // Remove only schemas owned by our SEO system.
      if (
        isServerPageSchema ||
        isGlobalPageSchema
      ) {
        element.remove();
      }
    });
}

// ============================================================
// JSON-LD SYNCHRONIZATION
// ============================================================

function synchronizeSchemas(schemas) {
  removeManagedPageSchemas();

  const existingSchemas = new Set();

  // Preserve existing global, Helmet-managed
  // and unrelated JSON-LD scripts.
  document.head
    .querySelectorAll(
      'script[type="application/ld+json"]'
    )
    .forEach((element) => {
      const parsed = parseSchemaElement(element);

      if (parsed) {
        existingSchemas.add(
          stableSerialize(parsed)
        );
      }
    });

  schemas.forEach((schema) => {
    if (!schema || typeof schema !== "object") {
      return;
    }

    if (isGlobalSchema(schema)) {
      return;
    }

    const signature = stableSerialize(schema);

    if (existingSchemas.has(signature)) {
      return;
    }

    const script =
      document.createElement("script");

    script.type = "application/ld+json";

    script.setAttribute(
      "data-ultra-global-schema",
      "true"
    );

    script.textContent = JSON.stringify(schema)
      .replace(/</g, "\\u003c");

    document.head.appendChild(script);

    existingSchemas.add(signature);
  });
}

// ============================================================
// APPLY SEO
// ============================================================

function applySeo(seo, pathname) {
  const canonical =
    seo.canonical ||
    `${SITE_URL}${pathname}`;

  if (seo.title) {
    document.title = seo.title;
  }

  setCanonical(canonical);

  const metadata = [
    ["name", "description", seo.description],
    ["name", "robots", seo.robots],
    ["property", "og:type", seo.ogType],
    ["property", "og:title", seo.ogTitle],

    [
      "property",
      "og:description",
      seo.ogDescription,
    ],

    [
      "property",
      "og:url",
      seo.ogUrl || canonical,
    ],

    [
      "property",
      "og:image",
      seo.ogImage,
    ],

    [
      "name",
      "twitter:card",
      seo.twitterCard,
    ],

    [
      "name",
      "twitter:title",
      seo.twitterTitle,
    ],

    [
      "name",
      "twitter:description",
      seo.twitterDescription,
    ],

    [
      "name",
      "twitter:image",
      seo.twitterImage,
    ],
  ];

  metadata.forEach(
    ([attribute, name, value]) => {
      setMeta(attribute, name, value);
    }
  );

  synchronizeSchemas(seo.schemas);
}

// ============================================================
// ROUTE HELPERS
// ============================================================

function isProductRoute(pathname) {
  return /^\/product\/[^/]+\/[^/]+\/?$/.test(
    pathname
  );
}

// ============================================================
// GLOBAL SEO COMPONENT
// ============================================================

export default function GlobalSEO() {
  const location = useLocation();

  const requestId = useRef(0);

  const previousPathname = useRef(null);

  useEffect(() => {
    const pathname = location.pathname;

    const currentRequest = ++requestId.current;

    const controller = new AbortController();

    const isRouteChange =
      previousPathname.current !== null &&
      previousPathname.current !== pathname;

    previousPathname.current = pathname;

    // Remove outdated managed page schemas only
    // when navigating between different routes.
    //
    // Preserve initial server-rendered schemas
    // until the current page takes ownership.
    if (isRouteChange) {
      removeManagedPageSchemas();
    }

    // ProductDetails already has its own SEO
    // component and React Helmet integration.
    //
    // Avoid competing with Product and
    // BreadcrumbList schema generation.
    if (isProductRoute(pathname)) {
      return () => controller.abort();
    }

    const loadSeo = async () => {
      try {
        const response = await fetch(
          `${SEO_BACKEND}${pathname}`,
          {
            signal: controller.signal,
            headers: {
              Accept: "text/html",
            },
          }
        );

        if (!response.ok) {
          throw new Error(
            `SEO request failed: ${response.status}`
          );
        }

        const html = await response.text();

        // Ignore cancelled or outdated requests.
        if (
          controller.signal.aborted ||
          currentRequest !== requestId.current
        ) {
          return;
        }

        const seo = extractSeo(html);

        // Do not overwrite metadata with an
        // incomplete or unavailable SSR response.
        if (!seo.title || !seo.canonical) {
          return;
        }

        applySeo(seo, pathname);
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error(
            "[GlobalSEO] Unable to synchronize SEO:",
            error
          );
        }
      }
    };

    loadSeo();

    return () => {
      controller.abort();
    };
  }, [location.pathname]);

  return null;
}
