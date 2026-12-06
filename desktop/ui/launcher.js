const form = document.querySelector('form');
const address = document.querySelector('#address');
const username = document.querySelector('#username');
const password = document.querySelector('#password');
const button = document.querySelector('button');
const status = document.querySelector('#status');
const error = document.querySelector('#error');

address.value = localStorage.getItem('odwyn-server') || address.value;

form.addEventListener('submit', async event => {
  event.preventDefault();
  button.disabled = true;
  status.textContent = 'Signing in…';
  error.textContent = '';
  try {
    const signIn = window.__TAURI__.core.invoke('connect', {
      address: address.value,
      username: username.value,
      password: password.value
    });
    password.value = '';
    const server = await signIn;
    localStorage.setItem('odwyn-server', server);
    status.textContent = 'Connected to Odwyn.';
  } catch (failure) {
    status.textContent = '';
    error.textContent = failure instanceof Error ? failure.message : String(failure);
    password.focus();
  } finally {
    button.disabled = false;
  }
});
