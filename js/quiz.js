document.addEventListener("DOMContentLoaded", function () {
  const form = document.getElementById("meterbolic-quiz-form");
  const steps = Array.from(document.querySelectorAll(".quiz-step"));
  const nextBtn = document.getElementById("quiz-next");
  const prevBtn = document.getElementById("quiz-prev");
  const progressText = document.getElementById("quiz-progress-text");
  const progressFill = document.getElementById("quiz-progress-fill");
  const thankyou = document.getElementById("quiz-thankyou");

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

    // Derived / suggestion logic: Baseline vs Response
    // Simple rule: deeper detail or higher severity => Response
    let suggestedProduct = "baseline";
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
    }

    data.suggested_product = suggestedProduct;
    data.source = "meterbolic_full_quiz_v1";
    data.step_completed = currentStep + 1;

    return data;
  }

  async function sendToN8n(partial = false) {
    const payload = collectData();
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
    // Check required radio fields and text / email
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
    return true;
  }

  nextBtn.addEventListener("click", async function () {
    if (!validateCurrentStep()) {
      // You can add a subtle shake or a text message here if you like
      return;
    }

    // After step 1, send partial so you can trigger abandoned-quiz emails
    if (currentStep === 0) {
      sendPartialAfterEmail();
    }

    // Last step: send full payload and show thank-you
    if (currentStep === totalSteps - 1) {
      await sendToN8n(false);
      form.style.display = "none";
      thankyou.style.display = "block";
      return;
    }

    let nextIndex = currentStep + 1;

    // Skip hormone step for males
    const hormoneStep = steps.findIndex((s) => s.id === "hormone-step");
    if (hormoneStep === nextIndex) {
      const sex = form.querySelector('input[name="sex"]:checked');
      if (sex && sex.value === "male") {
        nextIndex = nextIndex + 1;
      }
    }

    showStep(nextIndex);
  });

  prevBtn.addEventListener("click", function () {
    let prevIndex = currentStep - 1;

    // If going back from after hormone step and user is male, skip it
    const hormoneStepIndex = steps.findIndex((s) => s.id === "hormone-step");
    if (hormoneStepIndex === prevIndex) {
      const sex = form.querySelector('input[name="sex"]:checked');
      if (sex && sex.value === "male") {
        prevIndex = prevIndex - 1;
      }
    }

    if (prevIndex >= 0) showStep(prevIndex);
  });

  // init
  showStep(0);
});
