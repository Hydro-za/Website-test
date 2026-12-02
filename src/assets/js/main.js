/* Navigation, scroll reveal and contact form. No dependencies. */
(function () {
  "use strict";

  /* ---------- Mobile navigation ---------- */
  var toggle = document.querySelector(".nav-toggle");
  var nav = document.getElementById("site-nav");
  var header = document.querySelector(".site-header");
  if (toggle && nav) {
    var setOpen = function (open) {
      toggle.setAttribute("aria-expanded", String(open));
      nav.classList.toggle("is-open", open);
    };
    toggle.addEventListener("click", function () {
      setOpen(toggle.getAttribute("aria-expanded") !== "true");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setOpen(false);
        toggle.focus();
      }
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("click", function (e) {
      if (!header.contains(e.target)) setOpen(false);
    });
  }
  if (header) {
    var bar = document.querySelector(".scroll-progress");
    var onScroll = function () {
      header.classList.toggle("is-scrolled", window.scrollY > 8);
      if (bar) {
        var max = document.documentElement.scrollHeight - window.innerHeight;
        bar.style.setProperty("--p", max > 0 ? Math.min(1, window.scrollY / max).toFixed(4) : 0);
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* ---------- Mobile service package dropdown ---------- */
  var serviceToggle = document.querySelector(".nav-services__toggle");
  var serviceSubmenu = document.getElementById("nav-services-submenu");
  if (serviceToggle && serviceSubmenu) {
    serviceToggle.addEventListener("click", function () {
      var expanded = serviceToggle.getAttribute("aria-expanded") !== "true";
      serviceToggle.setAttribute("aria-expanded", String(expanded));
      serviceSubmenu.hidden = !expanded;
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && serviceToggle.getAttribute("aria-expanded") === "true") {
        serviceToggle.setAttribute("aria-expanded", "false");
        serviceSubmenu.hidden = true;
        serviceToggle.focus();
      }
    });
    var serviceNav = document.getElementById("site-nav");
    if (serviceNav) serviceNav.addEventListener("click", function (e) {
      if (e.target.closest(".nav-services__submenu a")) {
        serviceToggle.setAttribute("aria-expanded", "false");
        serviceSubmenu.hidden = true;
      }
    });
  }

  /* ---------- Scroll reveal for every site visual ---------- */
  var visualSelectors = "main .hero__media, main .split__media, main .detail__media, main .portfolio-project__visual, main figure, main picture";
  document.querySelectorAll(visualSelectors).forEach(function (visual) {
    if (!visual.hasAttribute("data-reveal")) visual.setAttribute("data-reveal", "");
    visual.classList.add("visual-reveal");
  });
  document.querySelectorAll("main img, main picture").forEach(function (visual) {
    if (!visual.closest("[data-reveal]")) {
      visual.setAttribute("data-reveal", "");
      visual.classList.add("visual-reveal");
    }
  });
  var items = document.querySelectorAll("[data-reveal]");
  if (items.length) {
    if ("IntersectionObserver" in window && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.documentElement.classList.add("reveal-ready");
      var io = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) {
              en.target.classList.add("is-visible");
              io.unobserve(en.target);
            }
          });
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.05 }
      );
      items.forEach(function (el) { io.observe(el); });
    } else {
      items.forEach(function (el) { el.classList.add("is-visible"); });
    }
  }

  /* ---------- Flowline 3D service engine interaction ---------- */
  var engine = document.querySelector("[data-flowline-engine]");
  if (engine && window.matchMedia && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var scene = engine.querySelector(".flowline-engine__scene");
    if (scene && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      engine.addEventListener("pointermove", function (event) {
        var rect = engine.getBoundingClientRect();
        var x = (event.clientX - rect.left) / rect.width - .5;
        var y = (event.clientY - rect.top) / rect.height - .5;
        scene.style.setProperty("--engine-tilt-x", (x * 5).toFixed(2) + "deg");
        scene.style.setProperty("--engine-tilt-y", (-y * 4).toFixed(2) + "deg");
      }, { passive: true });
      engine.addEventListener("pointerleave", function () {
        scene.style.setProperty("--engine-tilt-x", "0deg");
        scene.style.setProperty("--engine-tilt-y", "0deg");
      }, { passive: true });
    }
  }

  /* ---------- Lightweight 3D-style motion for every service visual ---------- */
  var motionStyle = document.createElement("style");
  motionStyle.textContent = [
    "@keyframes flowlineVisualFloat{0%,100%{translate:0 0}50%{translate:0 -8px}}",
    "@keyframes flowlineVisualFloatReduced{0%,100%{translate:0 0}50%{translate:0 -2px}}",
    "@keyframes flowlineVisualGlow{0%,100%{opacity:.45;transform:scale(.94)}50%{opacity:.8;transform:scale(1.04)}}",
    "@keyframes flowlineVisualShine{0%,100%{opacity:0;transform:translateX(-110%)}35%,65%{opacity:.22}100%{transform:translateX(110%)}}",
    "main .hero__media,main .split__media,main .detail__media,main .portfolio-project__visual{position:relative;isolation:isolate}",
    "main .split__media::before,main .detail__media::before{content:'';position:absolute;inset:12% 8%;z-index:-1;border-radius:32px;background:radial-gradient(ellipse,rgba(65,132,211,.2),rgba(65,132,211,0) 68%);filter:blur(18px);animation:flowlineVisualGlow 7s ease-in-out infinite}",
    "main .flowline-picture-motion{transform-origin:50% 55%;transform-style:preserve-3d;animation:flowlineVisualFloat 7s ease-in-out infinite;will-change:translate}",
    "main .hero__media img,main .split__media img,main .detail__media img,main figure img,main picture img{display:block;filter:none!important;transform:none!important;animation:none!important;image-rendering:auto}",
    "main .portfolio-project__visual>.mock-browser,main .portfolio-project__visual>.mock-app{transform-origin:50% 55%;filter:drop-shadow(0 24px 28px rgba(20,45,78,.15));animation:flowlineVisualFloat 8s ease-in-out infinite;will-change:transform}",
    "main .portfolio-project__visual>.mock-browser::after,main .portfolio-project__visual>.mock-app::after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.34) 48%,transparent 64%);animation:flowlineVisualShine 8s ease-in-out infinite}",
    "@media(hover:hover) and (pointer:fine){main .split__media img:hover,main .detail__media img:hover,main .hero__media img:hover{transform:translateY(-7px) scale(1.025)}}",
    "@media(prefers-reduced-motion:reduce){main .flowline-picture-motion{animation:flowlineVisualFloatReduced 14s ease-in-out infinite!important;will-change:translate}main .split__media::before,main .detail__media::before,main .portfolio-project__visual>.mock-browser::after,main .portfolio-project__visual>.mock-app::after{animation:none!important}main .portfolio-project__visual>.mock-browser,main .portfolio-project__visual>.mock-app{animation:flowlineVisualFloatReduced 14s ease-in-out infinite!important;will-change:translate}}"
  ].join("");
  document.head.appendChild(motionStyle);
  /* Give every image a stable visual wrapper so reveal and 3D motion never compete for the same transform. */
  document.querySelectorAll("main img").forEach(function(img){
    var visual = img.closest(".hero__media,.split__media,.detail__media,.portfolio-project__visual,figure,picture");
    if (!visual) visual = img.parentElement;
    if (visual && visual !== img) visual.classList.add("flowline-picture-motion");
  });
  document.querySelectorAll("main .hero__media,main .split__media,main .detail__media,main .portfolio-project__visual,main figure,main picture").forEach(function(el){
    el.classList.add("flowline-visual-motion","flowline-picture-motion");
  });

  /* ---------- Contact form ---------- */
  var form = document.getElementById("contact-form");
  if (!form) return;

  var status = document.getElementById("form-status");
  var submitBtn = form.querySelector('button[type="submit"]');
  var data = form.dataset;

  // Pre-fill from links such as /contact/?enquiry=quote&service=Renovations
  try {
    var params = new URLSearchParams(window.location.search);
    var typeSel = form.elements.enquiryType;
    var svc = params.get("service");
    var pkg = params.get("package");
    var desiredType = data.quoteType;
    if (svc) {
      var serviceName = svc.toLowerCase();
      if (serviceName.indexOf("ecommerce") !== -1 || serviceName.indexOf("e-commerce") !== -1) desiredType = "Ecommerce websites";
      else if (serviceName.indexOf("business systems") !== -1) desiredType = "Custom business systems";
      else if (serviceName.indexOf("website") !== -1) desiredType = "Website design";
    }
    if (params.get("enquiry") === "quote" && desiredType) {
      for (var i = 0; i < typeSel.options.length; i++) {
        if (typeSel.options[i].value === desiredType) typeSel.selectedIndex = i;
      }
    }
    if ((svc || pkg) && !form.elements.message.value) {
      var enquiryLines = [];
      if (svc) enquiryLines.push("I'm interested in: " + svc.slice(0, 120));
      if (pkg) enquiryLines.push("Package: " + pkg.slice(0, 120));
      form.elements.message.value = enquiryLines.join("\n") + "\n\n";
    }
  } catch (e) { /* non-critical */ }

  var rules = {
    name: function (v) { return v.trim().length < 2 ? "Please enter your full name." : ""; },
    email: function (v) {
      if (!v.trim()) return "Please enter your email address.";
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? "" : "Please enter a valid email address, like name@example.com.";
    },
    phone: function (v) {
      if (!v.trim()) return ""; // optional
      var digits = v.replace(/\D/g, "");
      return /^[+\d][\d\s().\-]*$/.test(v.trim()) && digits.length >= 7 && digits.length <= 15 ? "" : "Please enter a valid phone number, or leave it blank.";
    },
    enquiryType: function (v) { return v ? "" : "Please choose an enquiry type."; },
    message: function (v) { return v.trim().length < 10 ? "Please write a message of at least 10 characters." : ""; }
  };
  var ids = { name: "f-name", email: "f-email", phone: "f-phone", enquiryType: "f-type", message: "f-message" };

  function setError(name, msg) {
    var input = form.elements[name];
    var out = document.getElementById(ids[name] + "-err");
    var wrap = input.closest(".field");
    out.textContent = msg;
    wrap.classList.toggle("has-error", !!msg);
    if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
    return !msg;
  }
  function validateField(name) { return setError(name, rules[name](form.elements[name].value)); }

  Object.keys(rules).forEach(function (name) {
    var el = form.elements[name];
    el.addEventListener("blur", function () { if (el.value || el.hasAttribute("aria-invalid")) validateField(name); });
    el.addEventListener("input", function () { if (el.hasAttribute("aria-invalid")) validateField(name); });
    el.addEventListener("change", function () { if (el.hasAttribute("aria-invalid")) validateField(name); });
  });

  function show(kind, text, extraNode) {
    status.innerHTML = "";
    var box = document.createElement("div");
    box.className = "is-" + kind;
    var p = document.createElement("p");
    p.textContent = text;
    box.appendChild(p);
    if (extraNode) box.appendChild(extraNode);
    status.appendChild(box);
    status.focus();
  }

  function mailtoLink(values) {
    var subject = values.enquiryType + " (" + data.business + " website)";
    var body = "Name: " + values.name + "\nEmail: " + values.email + (values.phone ? "\nPhone: " + values.phone : "") + "\n\n" + values.message;
    var a = document.createElement("a");
    a.className = "btn btn--primary btn--sm";
    a.textContent = "Open in your email app";
    a.href = "mailto:" + data.mailto + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    return a;
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    status.innerHTML = "";

    var firstInvalid = null;
    Object.keys(rules).forEach(function (name) {
      if (!validateField(name) && !firstInvalid) firstInvalid = form.elements[name];
    });
    if (firstInvalid) {
      firstInvalid.focus();
      show("error", "Please fix the highlighted fields and try again.");
      firstInvalid.focus();
      return;
    }

    // Honeypot: bots fill hidden fields. Pretend success, send nothing.
    if (form.elements.website.value) { show("success", data.msgSuccess); form.reset(); return; }

    var values = {};
    Object.keys(rules).forEach(function (n) { values[n] = form.elements[n].value.trim(); });

    // No backend connected yet: be honest, offer a pre-filled email.
    if (!data.endpoint) {
      show("info", data.msgNotconnected, mailtoLink(values));
      return;
    }

    submitBtn.disabled = true;
    var original = submitBtn.textContent;
    submitBtn.textContent = "Sending…";

    var controller = "AbortController" in window ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 15000) : null;

    fetch(data.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        name: values.name, email: values.email, phone: values.phone,
        enquiryType: values.enquiryType, message: values.message,
        _subject: values.enquiryType + " (" + data.business + " website)",
        _page: window.location.href,
        website: form.elements.website.value
      }),
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        form.reset();
        show("success", data.msgSuccess);
      })
      .catch(function () {
        show("error", data.msgError, mailtoLink(values));
      })
      .then(function () {
        if (timer) clearTimeout(timer);
        submitBtn.disabled = false;
        submitBtn.textContent = original;
      });
  });
})();
