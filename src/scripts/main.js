/* Ameritex – comportamento do site (vanilla JS, progressivo: tudo funciona sem JS). */
(function () {
  'use strict';

  // ---------------------------------------------------------------- menu mobile
  var header = document.querySelector('.site-header');
  var toggle = document.querySelector('[data-nav-toggle]');
  if (header && toggle) {
    var setOpen = function (open) {
      header.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('no-scroll', open);
    };
    toggle.addEventListener('click', function () {
      setOpen(!header.classList.contains('nav-open'));
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && header.classList.contains('nav-open')) {
        setOpen(false);
        toggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth >= 1000 && header.classList.contains('nav-open')) setOpen(false);
    });
  }

  // submenu (produtos) – botão para telas de toque
  var subToggles = document.querySelectorAll('[data-submenu-toggle]');
  for (var i = 0; i < subToggles.length; i += 1) {
    subToggles[i].addEventListener('click', function (e) {
      var li = e.currentTarget.closest('.has-submenu');
      var open = li.classList.toggle('submenu-open');
      e.currentTarget.setAttribute('aria-expanded', String(open));
    });
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.has-submenu')) {
      var opened = document.querySelectorAll('.has-submenu.submenu-open');
      for (var j = 0; j < opened.length; j += 1) {
        opened[j].classList.remove('submenu-open');
        var btn = opened[j].querySelector('[data-submenu-toggle]');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }
    }
  });

  // ---------------------------------------------------------------- filtro de variantes
  var groups = document.querySelectorAll('[data-variants]');
  for (var g = 0; g < groups.length; g += 1) {
    (function (wrap) {
      var buttons = wrap.querySelectorAll('[data-filter]');
      var items = wrap.querySelectorAll('[data-group]');
      if (!buttons.length) return;
      for (var b = 0; b < buttons.length; b += 1) {
        buttons[b].addEventListener('click', function (e) {
          var filter = e.currentTarget.getAttribute('data-filter');
          for (var x = 0; x < buttons.length; x += 1) {
            var on = buttons[x] === e.currentTarget;
            buttons[x].classList.toggle('is-active', on);
            buttons[x].setAttribute('aria-pressed', String(on));
          }
          for (var y = 0; y < items.length; y += 1) {
            items[y].hidden = filter !== '*' && items[y].getAttribute('data-group') !== filter;
          }
        });
      }
    })(groups[g]);
  }

  // ---------------------------------------------------------------- lightbox
  var dlg = document.querySelector('[data-lightbox]');
  if (dlg && typeof dlg.showModal === 'function') {
    var img = dlg.querySelector('[data-lightbox-img]');
    var cap = dlg.querySelector('[data-lightbox-caption]');
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-lightbox-src]');
      if (!btn) return;
      e.preventDefault();
      img.src = btn.getAttribute('data-lightbox-src');
      img.alt = btn.getAttribute('data-lightbox-caption') || '';
      cap.textContent = btn.getAttribute('data-lightbox-caption') || '';
      dlg.showModal();
    });
    var close = dlg.querySelector('[data-lightbox-close]');
    if (close) close.addEventListener('click', function () { dlg.close(); });
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg) dlg.close();
    });
  }

  // ---------------------------------------------------------------- cadastro de novidades (Brevo)
  // Envia o cadastro em segundo plano para o formulário da Brevo. Só é chamado depois de a pessoa
  // marcar a caixa de autorização. Devolve uma Promise que resolve com true/false (ou null se o
  // navegador não tiver fetch; nesse caso o formulário do rodapé é enviado do jeito tradicional).
  var sendSignup = function (url, fields) {
    if (!url || !window.fetch || !window.FormData) return null;
    var body = new FormData();
    for (var k in fields) {
      if (Object.prototype.hasOwnProperty.call(fields, k) && fields[k]) body.append(k, fields[k]);
    }
    body.append('OPT_IN', '1');
    body.append('email_address_check', '');
    body.append('locale', 'pt');
    var post = function () {
      return fetch(url + '?isAjax=1', { method: 'POST', body: body, mode: 'cors', credentials: 'omit', keepalive: true })
        .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status)); })
        .then(function (json) { return json && json.success ? true : Promise.reject(new Error('recusado')); });
    };
    // a Brevo às vezes responde com erro passageiro: tenta mais uma vez antes de avisar a pessoa
    return post()
      .catch(function () {
        return new Promise(function (resolve) { setTimeout(resolve, 1500); }).then(post);
      })
      .catch(function () { return false; });
  };
  // avisa o módulo de medição (tracking.js), sem dados pessoais
  var notify = function (name, detail) {
    try {
      document.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
    } catch (err) {
      /* navegadores sem CustomEvent: segue sem medir */
    }
  };

  var newsForm = document.querySelector('[data-news-form]');
  if (newsForm && window.fetch && window.FormData) {
    var newsStatus = newsForm.querySelector('[data-news-status]');
    var newsButton = newsForm.querySelector('button[type="submit"]');
    var say = function (text, kind) {
      if (!newsStatus) return;
      newsStatus.textContent = text;
      newsStatus.className = 'news-form__status' + (kind ? ' is-' + kind : '');
    };
    newsForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!newsForm.checkValidity()) {
        newsForm.reportValidity();
        return;
      }
      var nd = new FormData(newsForm);
      var val = function (k) { return (nd.get(k) || '').toString().trim(); };
      // isca contra robôs: se vier preenchida, finge que deu certo e não envia nada
      if (val('email_address_check')) {
        say(newsForm.getAttribute('data-news-done'), 'ok');
        return;
      }
      if (newsButton) newsButton.disabled = true;
      say('Enviando…', '');
      sendSignup(newsForm.getAttribute('action'), { EMAIL: val('EMAIL'), TELEFONE: val('TELEFONE'), ORIGEM: val('ORIGEM') }).then(function (ok) {
        if (newsButton) newsButton.disabled = false;
        if (ok) {
          newsForm.reset();
          say(newsForm.getAttribute('data-news-done'), 'ok');
          notify('ameritex:newsletter', { origem: 'rodape' });
        } else {
          say('Não foi possível concluir o cadastro agora. Tente de novo em instantes ou fale com a gente pelo WhatsApp.', 'erro');
        }
      });
    });
  }

  // ---------------------------------------------------------------- formulário → WhatsApp
  var form = document.querySelector('[data-contact-form]');
  if (form) {
    // opção "Quero receber novidades": só aparece com JavaScript, e exige o e-mail quando marcada
    var newsUrl = form.getAttribute('data-news-url');
    var optinWrap = form.querySelector('[data-news-optin]');
    var optin = optinWrap ? optinWrap.querySelector('input[type="checkbox"]') : null;
    var emailField = form.querySelector('input[name="email"]');
    var emailLabel = emailField ? form.querySelector('label[for="' + emailField.id + '"]') : null;
    if (optinWrap && optin && emailField && newsUrl && window.fetch && window.FormData) {
      optinWrap.hidden = false;
      optin.addEventListener('change', function () {
        emailField.required = optin.checked;
        if (emailLabel) emailLabel.textContent = optin.checked ? 'E-mail *' : 'E-mail';
      });
    } else {
      optin = null;
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }
      var data = new FormData(form);
      var get = function (k) { return (data.get(k) || '').toString().trim(); };
      var lines = [
        'Olá! Vim pelo site da Ameritex e gostaria de um orçamento.',
        '',
        '*Nome:* ' + get('nome'),
        get('empresa') ? '*Empresa:* ' + get('empresa') : null,
        '*Cidade/UF:* ' + get('cidade'),
        '*Telefone:* ' + get('telefone'),
        get('email') ? '*E-mail:* ' + get('email') : null,
        get('tipo') ? '*Tipo de negócio:* ' + get('tipo') : null,
        get('produto') ? '*Produto de interesse:* ' + get('produto') : null,
        '',
        '*Mensagem:*',
        get('mensagem'),
      ].filter(function (l) { return l !== null; });
      var url = 'https://wa.me/' + form.getAttribute('data-wa') + '?text=' + encodeURIComponent(lines.join('\n'));
      notify('ameritex:lead', { produto: get('produto'), tipo: get('tipo') });
      // cadastro de novidades: só com a caixa marcada; não atrasa nem impede a abertura do WhatsApp
      if (optin && optin.checked && get('email')) {
        var sent = sendSignup(newsUrl, { EMAIL: get('email'), FIRSTNAME: get('nome'), TELEFONE: get('telefone'), ORIGEM: 'orcamento' });
        if (sent) sent.then(function (ok) { if (ok) notify('ameritex:newsletter', { origem: 'orcamento' }); });
      }
      window.open(url, '_blank', 'noopener');
    });
  }
})();
