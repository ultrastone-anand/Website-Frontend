
/* =========================================================
   GOOGLE RECAPTCHA V3 — SHARED FRONTEND UTILITY
========================================================= */

const SITE_KEY = String(
  import.meta.env.VITE_RECAPTCHA_SITE_KEY || ""
).trim();

const SCRIPT_ID = "ultrastones-recaptcha-v3";

const SCRIPT_TIMEOUT = 15000;

const EXECUTION_TIMEOUT = 10000;

let scriptLoadPromise = null;

/* =========================================================
   SUPPORTED CAPTCHA ACTIONS
========================================================= */

export const RECAPTCHA_ACTIONS = Object.freeze({
  CONTACT: "contact_request",

  SAMPLE: "sample_request",

  CEU: "ceu_request",

  DISPLAY: "display_request",

  CAREER: "career_application",

  PRODUCT_REGISTRATION: "product_registration",
});

/* =========================================================
   CONFIGURATION VALIDATION
========================================================= */

const validateConfiguration = () => {
  if (!SITE_KEY) {
    throw new Error(
      "Security verification is currently unavailable."
    );
  }

  if (
    typeof window === "undefined" ||
    typeof document === "undefined"
  ) {
    throw new Error(
      "Security verification requires a browser."
    );
  }
};

/* =========================================================
   TIMEOUT HELPER
========================================================= */

const withTimeout = (
  promise,
  timeout,
  message
) => {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(message));
    }, timeout);

    Promise.resolve(promise).then(
      (result) => {
        clearTimeout(timer);
        resolve(result);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
};

/* =========================================================
   WAIT FOR RECAPTCHA API
========================================================= */

const waitForRecaptchaReady = () => {
  return new Promise((resolve, reject) => {
    const recaptcha = window.grecaptcha;

    if (
      !recaptcha ||
      typeof recaptcha.ready !== "function"
    ) {
      reject(
        new Error(
          "Security verification failed to initialize."
        )
      );

      return;
    }

    try {
      recaptcha.ready(() => {
        if (
          typeof recaptcha.execute !== "function"
        ) {
          reject(
            new Error(
              "Security verification is unavailable."
            )
          );

          return;
        }

        resolve(recaptcha);
      });
    } catch (error) {
      reject(error);
    }
  });
};

/* =========================================================
   LOAD GOOGLE RECAPTCHA SCRIPT
========================================================= */

export const loadRecaptcha = async () => {
  validateConfiguration();

  // Reuse the existing API if already available.

  if (
    window.grecaptcha &&
    typeof window.grecaptcha.ready === "function" &&
    typeof window.grecaptcha.execute === "function"
  ) {
    return withTimeout(
      waitForRecaptchaReady(),
      SCRIPT_TIMEOUT,
      "Security verification initialization timed out."
    );
  }

  // Prevent duplicate script loading.

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  const loading = new Promise((resolve, reject) => {
    let script = document.getElementById(
      SCRIPT_ID
    );

    const isNewScript = !script;

    if (isNewScript) {
      script = document.createElement("script");

      script.id = SCRIPT_ID;

      script.src =
        "https://www.google.com/recaptcha/api.js" +
        `?render=${encodeURIComponent(SITE_KEY)}`;

      script.async = true;

      script.defer = true;
    }

    let timer;

    const cleanupListeners = () => {
      clearTimeout(timer);

      script.removeEventListener(
        "load",
        handleLoad
      );

      script.removeEventListener(
        "error",
        handleError
      );
    };

    const handleError = () => {
      cleanupListeners();

      script.remove();

      reject(
        new Error(
          "Unable to load security verification. " +
          "Please check your connection and try again."
        )
      );
    };

    const handleLoad = () => {
      cleanupListeners();

      withTimeout(
        waitForRecaptchaReady(),
        SCRIPT_TIMEOUT,
        "Security verification initialization timed out."
      ).then(resolve, reject);
    };

    script.addEventListener(
      "load",
      handleLoad,
      { once: true }
    );

    script.addEventListener(
      "error",
      handleError,
      { once: true }
    );

    timer = setTimeout(
      handleError,
      SCRIPT_TIMEOUT
    );

    if (isNewScript) {
      document.head.appendChild(script);
    }
  });

  scriptLoadPromise = loading.catch((error) => {
    scriptLoadPromise = null;

    document.getElementById(SCRIPT_ID)?.remove();

    throw error;
  });

  return scriptLoadPromise;
};

/* =========================================================
   GENERATE FRESH RECAPTCHA TOKEN
========================================================= */

export const getRecaptchaToken = async (
  action
) => {
  validateConfiguration();

  const allowedActions = Object.values(
    RECAPTCHA_ACTIONS
  );

  if (!allowedActions.includes(action)) {
    throw new Error(
      "Invalid security verification action."
    );
  }

  try {
    const recaptcha = await loadRecaptcha();

    const token = await withTimeout(
      recaptcha.execute(SITE_KEY, {
        action,
      }),
      EXECUTION_TIMEOUT,
      "Security verification timed out."
    );

    if (
      typeof token !== "string" ||
      token.trim() === "" ||
      token.length > 8192
    ) {
      throw new Error(
        "Invalid security verification token."
      );
    }

    return token;

  } catch (error) {
    // Never log CAPTCHA tokens or credentials.

    throw new Error(
      "Security verification could not be completed. " +
      "Please try again.",
      { cause: error }
    );
  }
};

/* =========================================================
   GENERATE SECURITY REQUEST HEADERS
========================================================= */

export const getRecaptchaHeaders = async (
  action
) => {
  const token = await getRecaptchaToken(
    action
  );

  return {
    "X-Recaptcha-Token": token,
  };
};
