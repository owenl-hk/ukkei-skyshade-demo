(() => {
  "use strict";

  const config = window.UKKEI_CONFIG;
  const api = secureUrl(config.SUPABASE_URL);
  const stripe = secureUrl(config.STRIPE_PAYMENT_LINK);
  const ready = api && config.SUPABASE_ANON_KEY.trim();
  const checkout = stripe?.hostname === "buy.stripe.com" ? stripe : null;
  const count = document.querySelector("#signup-count");
  const label = document.querySelector("#signup-label");
  const countStatus = document.querySelector("#count-status");
  const depositForm = document.querySelector("#deposit-form");
  const depositStatus = document.querySelector("#deposit-status");
  const pendingDeposit = "ukkei-pending-deposit";
  const offline = "This form is not connected yet. Please try again later.";
  const failed = "We couldn’t save this right now. Please try again.";
  let refreshing = false;

  class NotConnected extends Error {}

  function secureUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  async function request(path, data, prefer) {
    const key = config.SUPABASE_ANON_KEY.trim();
    const headers = { apikey: key, "Content-Type": "application/json" };
    if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;
    if (prefer) headers.Prefer = prefer;
    const response = await fetch(new URL(`/rest/v1/${path}`, api), {
      method: "POST",
      headers,
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) {
      const error = await response.json().catch(() => null);
      if (error?.code === "PGRST202" || error?.code === "PGRST205") throw new NotConnected();
    }
    return response;
  }

  function setStatus(element, message, error = false) {
    element.textContent = message;
    element.dataset.error = String(error);
  }

  async function refreshCount() {
    if (!ready) {
      countStatus.textContent = "Not connected";
      return;
    }
    if (refreshing) return;
    refreshing = true;
    try {
      const response = await request("rpc/traction_counts", {});
      if (!response.ok) throw new Error();
      const [counts] = await response.json();
      const signups = counts?.signups;
      if (!Number.isSafeInteger(signups) || signups < 0) throw new Error();
      count.textContent = new Intl.NumberFormat("en-GB").format(signups);
      label.textContent = signups === 1 ? "waitlist sign-up" : "waitlist sign-ups";
      countStatus.textContent = "Live";
    } catch (error) {
      countStatus.textContent = error instanceof NotConnected ? "Not connected" : "Unavailable";
    } finally {
      refreshing = false;
    }
  }

  function text(data, key) {
    return (data.get(key) || "").trim();
  }

  function email(data) {
    return text(data, "email").toLowerCase();
  }

  async function insert(table, values) {
    const response = await request(table, values, "return=minimal");
    if (!response.ok) throw new Error();
  }

  function bind(form, status, submit, available = ready) {
    const button = form.querySelector("button");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (button.disabled) return;
      if (!available) {
        setStatus(status, offline, true);
        return;
      }
      button.disabled = true;
      setStatus(status, "");
      try {
        if (await submit(new FormData(form), status)) return;
      } catch (error) {
        setStatus(status, error instanceof NotConnected ? offline : failed, true);
      }
      button.disabled = false;
    });
    button.disabled = false;
  }

  function getPending() {
    try {
      return sessionStorage.getItem(pendingDeposit);
    } catch {
      return null;
    }
  }

  function savePending(value) {
    try {
      if (value) sessionStorage.setItem(pendingDeposit, value);
      else sessionStorage.removeItem(pendingDeposit);
    } catch {
      return;
    }
  }

  async function recordReturn() {
    const url = new URL(location.href);
    if (url.searchParams.get("paid") !== "1") return;
    setStatus(depositStatus, "Thanks for coming back from checkout. Check your Stripe receipt to confirm your payment.");
    const pending = getPending();
    if (ready && pending) {
      try {
        await insert("deposit_events", { email: pending, event: "returned" });
        savePending(null);
      } catch {
        return;
      }
    }
    url.searchParams.delete("paid");
    history.replaceState(null, "", url);
  }

  const waitlistForm = document.querySelector("#waitlist-form");
  bind(waitlistForm, document.querySelector("#waitlist-status"), async (data, status) => {
    const name = text(data, "name");
    if (!name) {
      setStatus(status, "Please enter your name.", true);
      return;
    }
    const address = email(data);
    const response = await request("rpc/join_waitlist", {
      name,
      email: address,
      uni_halls: text(data, "uni_halls") || null,
      appliances: data.getAll("appliances"),
    });
    if (!response.ok) throw new Error();
    waitlistForm.reset();
    if (!depositForm.elements.email.value) depositForm.elements.email.value = address;
    setStatus(status, "Thanks — you’re on the Ukkei waitlist.");
    void refreshCount();
  });

  bind(depositForm, depositStatus, async (data) => {
    const address = email(data);
    await insert("deposit_events", { email: address, event: "clicked" });
    const paymentUrl = new URL(checkout);
    paymentUrl.searchParams.set("prefilled_email", address);
    savePending(address);
    location.assign(paymentUrl);
    return true;
  }, ready && checkout);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) depositForm.querySelector("button").disabled = false;
  });

  const landlordForm = document.querySelector("#landlord-form");
  bind(landlordForm, document.querySelector("#landlord-status"), async (data, status) => {
    const name = text(data, "name");
    const company = text(data, "company");
    if (!name || !company) {
      setStatus(status, "Please enter your name and organisation.", true);
      return;
    }
    await insert("landlord_loi", {
      name,
      email: email(data),
      company,
      properties: Number(data.get("properties")),
      units: Number(data.get("units")) || null,
      message: text(data, "message") || null,
      consent: data.has("consent"),
    });
    landlordForm.reset();
    setStatus(status, "Thanks — we’ve received your letter of intent.");
  });

  void recordReturn();
  void refreshCount();
  if (ready) setInterval(refreshCount, 10000);
})();
