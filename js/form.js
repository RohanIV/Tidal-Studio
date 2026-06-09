(function () {
  var form = document.querySelector('.quote-form');
  if (!form) return;

  var steps = Array.from(form.querySelectorAll('.form-step'));
  var btnBack = form.querySelector('[data-action="back"]');
  var btnNext = form.querySelector('[data-action="next"]');
  var btnSubmit = form.querySelector('[data-action="submit"]');
  var progressText = form.querySelector('.form-progress__text');
  var progressFill = form.querySelector('.form-progress__fill');
  var successEl = document.querySelector('.form-success');
  var currentStep = 0;
  var totalSteps = steps.length;

  function updateProgress() {
    var percent = ((currentStep + 1) / totalSteps) * 100;
    progressText.textContent = 'Step ' + (currentStep + 1) + ' of ' + totalSteps;
    progressFill.style.width = percent + '%';
  }

  function showStep(index) {
    steps.forEach(function (step, i) {
      step.classList.toggle('is-active', i === index);
    });

    currentStep = index;
    updateProgress();

    if (btnBack) btnBack.style.display = index === 0 ? 'none' : 'inline-flex';
    if (btnNext) btnNext.style.display = index === totalSteps - 1 ? 'none' : 'inline-flex';
    if (btnSubmit) btnSubmit.style.display = index === totalSteps - 1 ? 'inline-flex' : 'none';
  }

  function clearErrors(step) {
    step.querySelectorAll('.form-group--error').forEach(function (group) {
      group.classList.remove('form-group--error');
    });
    step.querySelectorAll('.form-error').forEach(function (err) {
      err.remove();
    });
  }

  function setError(group, message) {
    group.classList.add('form-group--error');
    var err = document.createElement('p');
    err.className = 'form-error';
    err.setAttribute('role', 'alert');
    err.textContent = message;
    group.appendChild(err);
  }

  function validateStep(index) {
    var step = steps[index];
    clearErrors(step);
    var valid = true;

    if (index === 0) {
      var business = step.querySelector('[name="business"]');
      var description = step.querySelector('[name="description"]');
      if (!business.value.trim()) {
        setError(business.closest('.form-group'), 'Please enter your business name.');
        valid = false;
      }
      if (!description.value.trim()) {
        setError(description.closest('.form-group'), 'Please tell us what you do.');
        valid = false;
      }
    }

    if (index === 1) {
      if (!step.querySelector('[name="logo"]:checked')) {
        var logoGroup = step.querySelector('.radio-group').closest('.form-group');
        setError(logoGroup, 'Please select an option.');
        valid = false;
      }
    }

    if (index === 2) {
      if (!step.querySelector('[name="pages"]:checked')) {
        var pagesGroup = step.querySelector('.checkbox-group').closest('.form-group');
        setError(pagesGroup, 'Please select at least one page.');
        valid = false;
      }
    }

    if (index === 5) {
      var name = step.querySelector('[name="name"]');
      var email = step.querySelector('[name="email"]');
      if (!name.value.trim()) {
        setError(name.closest('.form-group'), 'Please enter your name.');
        valid = false;
      }
      if (!email.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
        setError(email.closest('.form-group'), 'Please enter a valid email address.');
        valid = false;
      }
    }

    return valid;
  }

  if (btnNext) {
    btnNext.addEventListener('click', function () {
      if (!validateStep(currentStep)) return;
      if (currentStep < totalSteps - 1) showStep(currentStep + 1);
    });
  }

  if (btnBack) {
    btnBack.addEventListener('click', function () {
      if (currentStep > 0) showStep(currentStep - 1);
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validateStep(currentStep)) return;

    var formData = new FormData(form);

    fetch('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(formData).toString()
    })
      .then(function () {
        form.classList.add('is-submitted');
        if (successEl) successEl.classList.add('is-visible');
      })
      .catch(function () {
        form.submit();
      });
  });

  showStep(0);
})();
