(() => {
  function toWebVtt(source) {
    const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    if (/^WEBVTT(?:$|[ \t\n])/.test(text)) return text + '\n';
    const timing = /^(\d{1,}:\d{2}:\d{2})[,.](\d{1,3})[ \t]*-->[ \t]*(\d{1,}:\d{2}:\d{2})[,.](\d{1,3})(?:[ \t]+.*)?$/gm;
    let count = 0;
    const body = text.replace(timing, (_, from, startMs, to, endMs) => {
      count++;
      return from.padStart(8, '0') + '.' + startMs.padEnd(3, '0') + ' --> ' +
        to.padStart(8, '0') + '.' + endMs.padEnd(3, '0');
    });
    if (!count) throw new Error('No subtitle timings');
    return 'WEBVTT\n\n' + body + '\n';
  }

  function attach(player, episode) {
    const choices = episode.subtitles || [];
    if (!choices.length) return;
    const view = player.closest('.reel-view');
    const toolbar = view.querySelector('.reel-top-tools:last-child');
    const timeline = view.querySelector('.reel-timeline');
    const control = document.createElement('label');
    control.className = 'reel-round subtitle-control';
    control.innerHTML = '<svg viewBox="0 0 26 22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><rect x="2" y="4" width="22" height="14" rx="3"/><path d="M11 8.6a3 3 0 1 0 0 4.8m8-4.8a3 3 0 1 0 0 4.8"/></svg>';
    const picker = document.createElement('select');
    picker.setAttribute('aria-label', ui('Subtitles'));
    const auto = choices.find((item) => item.lang === episode.default_subtitle_lang) || choices[0];
    picker.add(new Option(ui('Auto') + ' · ' + auto.label, 'auto'));
    for (const choice of choices) picker.add(new Option(choice.label, 'lang:' + choice.lang));
    picker.add(new Option(ui('Off'), 'off'));
    function preferredValue() {
      const saved = String(read('subtitle-language', 'auto')).toLowerCase();
      return [...picker.options].find((option) => option.value.toLowerCase() === saved)?.value || 'auto';
    }
    picker.value = preferredValue();
    control.append(picker);
    toolbar.insertBefore(control, toolbar.querySelector('[data-feed="mute"]'));

    const caption = document.createElement('div');
    caption.className = 'reel-subtitle';
    const line = document.createElement('span');
    caption.append(line);
    player.parentElement.append(caption);
    let controller, element, blobUrl;

    function clearTrack() {
      controller?.abort();
      if (element) {
        element.track.mode = 'disabled';
        element.remove();
        element = null;
      }
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = null;
      line.textContent = '';
    }

    function display(cues) {
      const value = Array.from(cues || [], (cue) => cue.getCueAsHTML().textContent).join('\n');
      if (line.textContent !== value) line.textContent = value;
    }

    function paintAt(time) {
      const cues = element?.track.cues;
      display(Array.from(cues || []).filter((cue) => cue.startTime <= time && time < cue.endTime));
    }

    function paint() {
      // A buffered seek can leave activeCues on the last decoded frame.
      if (player.seeking || player.paused) paintAt(player.currentTime);
      else display(element?.track.activeCues);
    }

    function previewSeek() {
      paintAt(timeline.valueAsNumber);
    }

    async function apply() {
      clearTrack();
      picker.querySelector('option[value="retry"]')?.remove();
      const setting = picker.value;
      const choice = setting === 'off' ? null :
        choices.find((item) => 'lang:' + item.lang === setting) || auto;
      control.title = 'Subtitles · ' + (choice?.label || 'Off');
      control.classList.toggle('captions-off', !choice);
      if (!choice) return;
      controller = new AbortController();
      const { signal } = controller;
      function failed() {
        if (signal.aborted) return;
        clearTrack();
        control.title = 'Subtitles unavailable · choose a language to retry';
        picker.add(new Option('Retry loading subtitles', 'retry'));
        notify('Subtitles could not load. Open CC to retry.');
      }
      try {
        const response = await fetch(choice.url, { signal, credentials: 'same-origin', referrerPolicy: 'no-referrer' });
        if (!response.ok) throw new Error('Subtitle request failed');
        const contents = toWebVtt(await response.text());
        if (signal.aborted) return;
        blobUrl = URL.createObjectURL(new Blob([contents], { type: 'text/vtt;charset=utf-8' }));
        element = document.createElement('track');
        element.kind = 'subtitles';
        element.label = choice.label;
        element.srclang = choice.lang;
        element.default = true;
        element.src = blobUrl;
        element.addEventListener('error', failed, { once: true, signal });
        element.addEventListener('load', () => {
          if (!element.track.cues?.length) failed();
          else paint();
        }, { once: true, signal });
        element.track.addEventListener('cuechange', paint, { signal });
        player.append(element);
        // Let the browser time the cues; the inline layer keeps them above the controls.
        element.track.mode = 'hidden';
      } catch {
        failed();
      }
    }

    picker.addEventListener('change', () => {
      if (picker.value === 'retry') {
        picker.value = preferredValue();
      } else write('subtitle-language', picker.value);
      void apply();
    });
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    player.addEventListener('seeking', paint, options);
    player.addEventListener('seeked', paint, options);
    player.addEventListener('pause', paint, options);
    timeline?.addEventListener('input', previewSeek, options);
    void apply();
    return () => {
      clearTrack();
      listeners.abort();
      control.remove();
      caption.remove();
    };
  }

  window.LumaSubtitles = { attach };
})();
