import './style.css';
import { watchAuthState, signIn, signOutUser } from './lib/auth.js';
import { watchAccount } from './lib/account.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const cashFmt = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

function main() {
  const app = document.querySelector('#app');
  const wrap = el('div', 'wrap');

  const masthead = el('header', 'masthead');
  masthead.append(el('h1', null, 'Delphi Vates'));
  const authArea = el('div', 'auth-area');
  masthead.append(authArea);

  const tagline = el(
    'p',
    'tagline',
    'Practice day trading against real market prices with fake money — any stock, ETF, or crypto symbol, no curated list.',
  );

  const main_ = el('div', 'main');
  main_.append(el('p', 'status-line', 'Sign in to open your paper-trading portfolio.'));

  const footer = el('footer');
  footer.append(
    el(
      'p',
      null,
      'Simulated trading with fake money — not real orders, not financial advice. Prices are real-time IEX quotes via Alpaca; execution is simulated, not routed to any exchange.',
    ),
  );

  wrap.append(masthead, tagline, main_, footer);
  app.append(wrap);

  let unwatchAccount = null;

  function renderSignedOut() {
    authArea.replaceChildren();
    const button = el('button', 'chip sign-in', 'Sign in with Google');
    button.addEventListener('click', () => signIn().catch((err) => console.error(err)));
    authArea.append(button);

    main_.replaceChildren(el('p', 'status-line', 'Sign in to open your paper-trading portfolio.'));
  }

  function renderSignedIn(user) {
    authArea.replaceChildren();
    authArea.append(el('span', 'user-name', user.displayName ?? user.email));
    const button = el('button', 'chip sign-out', 'Sign out');
    button.addEventListener('click', () => signOutUser().catch((err) => console.error(err)));
    authArea.append(button);

    main_.replaceChildren(el('p', 'status-line', 'Loading your portfolio…'));
    unwatchAccount = watchAccount(user.uid, (account) => {
      if (!account) {
        main_.replaceChildren(
          el(
            'p',
            'status-line',
            'No portfolio yet — the account-setup backend isn’t deployed here yet.',
          ),
        );
        return;
      }
      main_.replaceChildren(el('p', 'cash-balance', `Cash: ${cashFmt.format(account.cash)}`));
    });
  }

  watchAuthState((user) => {
    if (unwatchAccount) {
      unwatchAccount();
      unwatchAccount = null;
    }
    if (user) renderSignedIn(user);
    else renderSignedOut();
  });
}

main();
