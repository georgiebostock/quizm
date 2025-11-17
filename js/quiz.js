document.addEventListener("DOMContentLoaded", function () {
  const form = document.getElementById("meterbolic-quiz-form");
  const steps = Array.from(document.querySelectorAll(".quiz-step"));
  const nextBtn = document.getElementById("quiz-next");
  const prevBtn = document.getElementById("quiz-prev");
  const progressText = document.getElementById("quiz-progress-text");
  const progressFill = document.getElementById("quiz-progress-fill");
  const thankyou = document.getElementById("quiz-thankyou");
  const checkoutLink = document.getElementById("quiz-checkout-link");

  // Right-hand summary
  const quizRecommendation = document.getElementById("quizRecommendation");
  const recommendedProductName = document.getElementById("recommendedProductName");
  const recommendedProductDesc = document.getElementById("recommendedProductDesc");
  const recommendedCollection = document.getElementById("recommendedCollection");
  const quizUrgency = document.getElementById("quizUrgency");
  const recommendedTiming = document.getElementById("recommendedTiming");

  const totalSteps = steps.length; // 16
  let currentStep = 0;

  // TODO: put your real n8n webhook URL here
  const n8nWebhookUrl = "https://YOUR-N8N-URL/webhook/meterbolic-quiz";

  function updateProgress() {
    progressText.textContent = `Step ${currentStep + 1} of ${totalSteps}`;
    const pct = ((currentStep + 1) / totalSteps) * 100;
    progressFill.style.width = `${pct}%`;
  }

  function showStep(index) {
    steps.forEach((step, i) => {
      step.classList.toggle("active", i === index);
    });
    currentStep = index;
    prevBtn.style.display = currentStep === 0 ? "none" : "inline-flex";
    nextBtn.textContent = currentStep === totalSteps - 1 ? "Finish" : "Next";
    updateProgress();
  }

  function collectData() {
    const data = {};
    const formData = new FormData(form);

    formData.forEach((value, key) => {
      if (key === "symptoms") {
        if (!data.symptoms) data.symptoms = [];
        data.symptoms.push(value);
      } else {
        data[key] = value;
      }
    });

    // Derive suggested product (Baseline vs Response)
    let suggestedProduct = "baseline";
    let suggestedProductName = "Baseline";
    let suggestedProductDesc = "Fasting-only test to get your core metabolic numbers.";

    const severity = data.severity;
    const detail = data.detail_level;
    const goal = data.primary_goal;

    const highSeverity =
      severity === "quite_a_lot" || severity === "really_impacting";
    const deepDetail = detail === "deep" || detail === "full";
    const highGoal =
      goal === "hormones" || goal === "weight" || goal === "energy";

    if (highSeverity || deepDetail || highGoal) {
      suggestedProduct = "response";
      suggestedProductName = "Meterbolic Response";
      suggestedProductDesc = "Fasting + food challenge over ~3 hours to see how your body handles sugar.";
    }

    data.suggested_product = suggestedProduct;

    // Derive suggested timing from readiness
    let timingText = "";
    if (data.readiness === "this_week") timingText = "Best to test this week.";
    else if (data.readiness === "this_month") timingText = "Within the next month is ideal.";
    else if (data.readiness === "later") timingText = "You can plan this in for a later date.";
    else if (data.readiness === "exploring") timingText = "You’re exploring for now — you’ll know when it feels right.";

    data.suggested_timing = timingText;

    // Attach a human-readable map for collection preference
    let collectionName = "";
    if (data.collection_preference === "finger-prick") {
      collectionName = "Finger prick";
    } else if (data.collection_preference === "tasso") {
      collectionName = "Tasso (upper arm device)";
    }
    data.collection_name = collectionName;

    data.source = "meterbolic_full_quiz_v1";
    data.step_completed = currentStep + 1;

    return { data, suggestedProduct, suggestedProductName, suggestedProductDesc, collectionName, timingText };
  }

  async function sendToN8n(partial = false) {
    const result = collectData();
    const payload = result.data;
    payload.partial = partial;

    try {
      await fetch(n8nWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.warn("Failed to send quiz data to n8n", err);
    }

    return result;
  }

  function sendPartialAfterEmail() {
    const email = form.querySelector('input[name="email"]').value;
    const firstName = form.querySelector('input[name="first_name"]').value;
    if (email && firstName) {
      sendToN8n(true);
    }
  }

  function validateCurrentStep() {
    const activeStep = steps[currentStep];
    const requiredInputs = activeStep.querySelectorAll("input[required]");

    for (const input of requiredInputs) {
      if (input.type === "radio") {
        const group = activeStep.querySelectorAll(`input[name="${input.name}"]`);
        const anyChecked = Array.from(group).some((g) => g.checked);
        if (!anyChecked) return false;
      } else if (!input.value) {
        return false;
      }
    }

    // For the symptoms step, we allow 0–2, no extra validation needed here
    return true;
  }

  nextBtn.addEventListener("click", async function () {
    if (!validateCurrentStep()) {
      // You can add a small “Please choose an option” message here if you like
      return;
    }

    // After step 1 (email), send partial so you can do abandoned-quiz flows
    if (currentStep === 0) {
      sendPartialAfterEmail();
    }

    // Last step: send full payload, update right-hand card, show thank-you
    if (currentStep === totalSteps - 1) {
      const result = await sendToN8n(false);

      // Update right-hand summary
      if (quizRecommendation && recommendedProductName && recommendedProductDesc && recommendedCollection) {
        recommendedProductName.textContent = result.suggestedProductName;
        recommendedProductDesc.textContent = result.suggestedProductDesc;
        recommendedCollection.textContent = result.collectionName || "We’ll confirm this at checkout.";
        quizRecommendation.style.display = "block";
      }

      if (quizUrgency && recommendedTiming) {
        if (result.timingText) {
          recommendedTiming.textContent = result.timingText;
          quizUrgency.style.display = "block";
        }
      }

      // Set checkout link with query params so you can pre-select later if you want
      if (checkoutLink) {
        const url = new URL(window.location.origin + "/checkout.html");
        url.searchParams.set("product", result.suggestedProduct); // "baseline" or "response"
        if (result.data.collection_preference) {
          url.searchParams.set("method", result.data.collection_preference); // "finger-prick" or "tasso"
        }
        checkoutLink.href = url.toString();
      }

      form.style.display = "none";
      thankyou.style.display = "block";
      return;
    }

    let nextIndex = currentStep + 1;

    // Skip hormone step for males
    const hormoneStepIndex = steps.findIndex((s) => s.id === "hormone-step");
    if (hormoneStepIndex === nextIndex) {
      const sex = form.querySelector('input[name="sex"]:checked');
      if (sex && sex.value === "male") {
        nextIndex = nextIndex + 1;
      }
    }

    showStep(nextIndex);
  });

  prevBtn.addEventListener("click", function () {
    let prevIndex = currentStep - 1;

    const hormoneStepIndex = steps.findIndex((s) => s.id === "hormone-step");
    if (hormoneStepIndex === prevIndex) {
      const sex = form.querySelector('input[name="sex"]:checked');
      if (sex && sex.value === "male") {
        prevIndex = prevIndex - 1;
      }
    }

    if (prevIndex >= 0) {
      showStep(prevIndex);
    }
  });

  // init
  showStep(0);
});

