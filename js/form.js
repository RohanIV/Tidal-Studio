(function () {
  var form = document.querySelector('.quote-form');
  if (!form) return;

  var successEl = document.querySelector('.form-success');

  function clearErrors() {
    form.querySelectorAll('.form-group--error').forEach(function (group) {
      group.classList.remove('form-group--error');
    });
    form.querySelectorAll('.form-error').forEach(function (err) {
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

  function validate() {
    clearErrors();
    var valid = true;

    var name = form.querySelector('[name="name"]');
    var email = form.querySelector('[name="email"]');
    var business = form.querySelector('[name="business"]');
    var message = form.querySelector('[name="message"]');

    if (!name.value.trim()) {
      setError(name.closest('.form-group'), 'Please enter your name.');
      valid = false;
    }

    if (!email.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value)) {
      setError(email.closest('.form-group'), 'Please enter a valid email address.');
      valid = false;
    }

    if (!business.value.trim()) {
      setError(business.closest('.form-group'), 'Please enter your business name.');
      valid = false;
    }

    if (!message.value.trim()) {
      setError(message.closest('.form-group'), 'Please tell me a bit about your project.');
      valid = false;
    }

    return valid;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate()) return;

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
})();
