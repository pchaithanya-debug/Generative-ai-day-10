(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const API_BASE = (window.APP_CONFIG && window.APP_CONFIG.API_BASE) || '';
  let selectedFile = null;
  let current = null;
  let resumeText = '';
  let jobDesc = '';
  let charts = {};

  const ANALYSIS_TEXT = {
    analyzing: 'Analyzing your resume...',
    aiReview: 'Asking Gemini to review your resume...',
    interview: 'Generating interview questions...',
    bullet: 'Improving your bullet with Gemini...',
  };

  /* ---------------- Toasts ---------------- */
  function showToast(message, type) {
    const stack = $('toastStack');
    const el = document.createElement('div');
    el.className = 'toast-msg ' + (type || '');
    const icon = type === 'error' ? 'fa-circle-exclamation' : type === 'success' ? 'fa-circle-check' : 'fa-circle-info';
    el.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHtml(maskSecrets(message))}</span>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.classList.add('toast-out');
      setTimeout(() => el.remove(), 320);
    }, 5000);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function maskSecrets(str) {
    return String(str || '')
      .replace(/(?:AQ|AIza|ya29)\.[A-Za-z0-9._-]{10,}|\b[A-Za-z0-9]{40,}\b/g, '[REDACTED]');
  }

  /* ---------------- Input mode tabs ---------------- */
  function setTab(tab) {
    $('tabUploadBtn').classList.toggle('active', tab === 'upload');
    $('tabPasteBtn').classList.toggle('active', tab === 'paste');
    $('uploadPanel').classList.toggle('d-none', tab !== 'upload');
    $('pastePanel').classList.toggle('d-none', tab !== 'paste');
  }

  /* ---------------- File handling ---------------- */
  function handleFile(file) {
    const ext = (file.name || '').toLowerCase().split('.').pop();
    if (!['pdf', 'docx', 'txt'].includes(ext)) {
      showToast('Unsupported file type. Please upload a .pdf, .docx, or .txt file.', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('File is too large. The maximum allowed size is 5 MB.', 'error');
      return;
    }
    selectedFile = file;
    $('fileName').textContent = file.name;
    $('fileChip').classList.remove('d-none');
    $('dropzone').classList.add('d-none');
    refreshAnalyzeState();
  }

  function removeFile() {
    selectedFile = null;
    $('resumeFile').value = '';
    $('fileChip').classList.add('d-none');
    $('dropzone').classList.remove('d-none');
    refreshAnalyzeState();
  }

  function resumeIsReady() {
    if (selectedFile) return true;
    return $('resumeText').value.trim().length >= 20 ||
           $('resumeTextPaste').value.trim().length >= 20;
  }

  function jobIsReady() {
    return $('jobDesc').value.trim().length >= 20;
  }

  function refreshAnalyzeState() {
    const ready = resumeIsReady() && jobIsReady();
    $('analyzeBtn').disabled = !ready;
    if (ready) {
      $('analyzeHint').innerHTML = '<i class="fa-solid fa-circle-check text-success me-1"></i>Ready — run your analysis.';
    } else {
      const parts = [];
      if (!resumeIsReady()) parts.push('resume');
      if (!jobIsReady()) parts.push('job description');
      $('analyzeHint').innerHTML = `<i class="fa-solid fa-circle-info me-1"></i>Waiting for your ${parts.join(' and ')}.`;
    }
  }

  function getResumeText() {
    return ($('resumeText').value.trim() || $('resumeTextPaste').value.trim());
  }

  /* ---------------- Loading ---------------- */
  function setLoading(show, message) {
    $('loadingOverlay').classList.toggle('d-none', !show);
    if (message) $('loadingText').textContent = message;
  }

  function setAnalyzeBtnBusy(busy) {
    $('analyzeBtn').querySelector('.btn-label').classList.toggle('d-none', busy);
    $('analyzeBtn').querySelector('.btn-spinner').classList.toggle('d-none', !busy);
    $('analyzeBtn').disabled = busy;
  }

  /* ---------------- Analysis flow ---------------- */
  async function analyze() {
    const jd = $('jobDesc').value.trim();
    const pasted = getResumeText();
    if (!resumeIsReady() || !jd) {
      showToast('Please provide both a resume and a job description.', 'error');
      return;
    }
    setLoading(true, ANALYSIS_TEXT.analyzing);
    setAnalyzeBtnBusy(true);
    try {
      let response;
      if (selectedFile) {
        const fd = new FormData();
        fd.append('resume', selectedFile);
        fd.append('job_description', jd);
        if (pasted) fd.append('resume_text', pasted);
        response = await fetch(`${API_BASE}/api/analyze`, { method: 'POST', body: fd });
      } else {
        response = await fetch(`${API_BASE}/api/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resume_text: pasted, job_description: jd }),
        });
      }
      const data = await response.json();
      if (!data.success) throw new Error(data.error || 'Analysis failed. Please try again.');
      current = data;
      resumeText = data.resume_text;
      jobDesc = jd;
      renderResults(data);
      $('results').scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      showToast(err.message || 'Something went wrong during analysis.', 'error');
    } finally {
      setLoading(false);
      setAnalyzeBtnBusy(false);
    }
  }

  /* ---------------- Charts ---------------- */
  function destroyChart(name) {
    if (charts[name]) { charts[name].destroy(); delete charts[name]; }
  }

  function scoreColor(score) {
    if (score >= 80) return '#34d399';
    if (score >= 60) return '#22d3ee';
    if (score >= 40) return '#fbbf24';
    return '#fb7185';
  }

  function statusColor(score) {
    return scoreColor(score);
  }

  function matchStatus(score) {
    if (score >= 80) return 'Strong Match';
    if (score >= 60) return 'Good Match';
    if (score >= 40) return 'Fair Match';
    return 'Needs Improvement';
  }

  function renderScoreChart(score) {
    destroyChart('score');
    const ctx = $('atsScoreChart').getContext('2d');
    const color = scoreColor(score);
    charts.score = new Chart(ctx, {
      type: 'doughnut',
      data: {
        datasets: [{
          data: [score, 100 - score],
          backgroundColor: [color, 'rgba(255,255,255,0.07)'],
          borderWidth: 0,
          borderRadius: 14,
        }],
      },
      options: {
        cutout: '78%',
        responsive: true,
        maintainAspectRatio: false,
        animation: { animateRotate: true, animateScale: true },
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
      },
    });
  }

  function renderHealthChart(health) {
    destroyChart('health');
    const lengthMap = { good: 100, too_short: 60, too_long: 70 };
    const contact = Object.values(health.contact).filter(Boolean).length / 4 * 100;
    const verbs = Math.min(100, health.action_verbs.count / 8 * 100);
    const quant = Math.min(100, health.quantified_results.count / 4 * 100);
    const sections = Object.keys(health.sections).length / 9 * 100;
    const ctx = $('healthChart').getContext('2d');
    charts.health = new Chart(ctx, {
      type: 'radar',
      data: {
        labels: ['Length', 'Contact', 'Action Verbs', 'Quantified', 'Sections'],
        datasets: [{
          data: [lengthMap[health.length], contact, verbs, quant, sections],
          backgroundColor: 'rgba(99,102,241,0.25)',
          borderColor: '#818cf8',
          borderWidth: 2,
          pointBackgroundColor: '#22d3ee',
          pointBorderColor: '#0c1220',
          pointRadius: 4,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          r: {
            min: 0, max: 100,
            ticks: { display: false, stepSize: 25 },
            grid: { color: 'rgba(255,255,255,0.08)' },
            angleLines: { color: 'rgba(255,255,255,0.08)' },
            pointLabels: { color: '#8b94a7', font: { size: 11, family: 'Inter' } },
          },
        },
        plugins: { legend: { display: false } },
      },
    });
  }

  function renderKeywordChart(rows) {
    destroyChart('keyword');
    const top = rows.slice(0, 12).reverse();
    const ctx = $('keywordChart').getContext('2d');
    const colors = top.map(r => {
      if (r.status === 'ok') return 'rgba(52,211,153,0.85)';
      if (r.status === 'warn') return 'rgba(251,191,36,0.85)';
      return 'rgba(251,113,133,0.85)';
    });
    charts.keyword = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: top.map(r => r.keyword.length > 16 ? r.keyword.slice(0, 15) + '…' : r.keyword),
        datasets: [{
          data: top.map(r => r.job),
          backgroundColor: colors,
          borderRadius: 6,
          borderSkipped: false,
        }],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.06)' }, ticks: { color: '#8b94a7', precision: 0 } },
          y: { grid: { display: false }, ticks: { color: '#b8c0d0', font: { size: 11 } } },
        },
      },
    });
  }

  /* ---------------- Rendering ---------------- */
  function renderResults(data) {
    $('results').classList.remove('d-none');

    const score = data.score;
    const status = matchStatus(score);
    const color = scoreColor(score);

    $('scoreNumber').textContent = score;
    $('scoreNumber').style.color = color;
    const badge = $('scoreStatusBadge');
    badge.style.background = color + '22';
    badge.style.color = color;
    badge.style.border = '1px solid ' + color + '55';
    $('scoreStatusText').textContent = status;

    renderScoreChart(score);
    renderBreakdown(data.score_breakdown.components);
    renderMatchedMissing(data);
    renderHealth(data.health);
    renderSections(data.health.sections);
    renderKeywords(data);
    renderSuggestions(data);
    renderBullets(data.resume_text);

    if (data.note) showToast(data.note, 'info');
  }

  function renderBreakdown(components) {
    const labels = {
      skill_match: { label: 'Skill Match', icon: 'fa-bullseye', key: 'skill_match' },
      resume_health: { label: 'Resume Health', icon: 'fa-heart-pulse', key: 'resume_health' },
      keyword_coverage: { label: 'Keyword Coverage', icon: 'fa-key', key: 'keyword_coverage' },
      sections: { label: 'Sections', icon: 'fa-layer-group', key: 'sections' },
      impact: { label: 'Impact Quality', icon: 'fa-bolt', key: 'impact' },
    };
    const container = $('breakdownCards');
    container.innerHTML = '';
    Object.keys(labels).forEach((key, i) => {
      const info = labels[key];
      const value = components[key] != null ? components[key] : 0;
      const color = scoreColor(value);
      const isNull = key === 'skill_match' && components[key] == null;
      container.insertAdjacentHTML('beforeend', `
        <div class="col-md-6 col-xl-4">
          <div class="breakdown-card h-100" style="animation-delay:${i * 0.06}s">
            <div class="bd-label"><i class="fa-solid ${info.icon}"></i>${info.label}</div>
            <div class="bd-value" style="color:${color}">${isNull ? 'N/A' : value + '%'}</div>
            <div class="progress">
              <div class="progress-bar" style="width:${value}%;background:${color}"></div>
            </div>
          </div>
        </div>`);
    });
  }

  function renderMatchedMissing(data) {
    const matchedBox = $('matchedSkills');
    matchedBox.innerHTML = '';
    const sm = data.skill_match;

    if (sm.matched_count === 0) {
      $('noMatchedSkills').classList.remove('d-none');
    } else {
      $('noMatchedSkills').classList.add('d-none');
      sm.matched.forEach((m, i) => {
        const high = m.priority === 'HIGH';
        matchedBox.insertAdjacentHTML('beforeend',
          `<span class="skill-badge ${high ? 'high' : ''}" style="animation-delay:${i * 0.04}s">
            <i class="fa-solid fa-check"></i>${escapeHtml(m.skill)}
          </span>`);
      });
    }

    const missingBox = $('missingSkills');
    missingBox.innerHTML = '';
    if (sm.missing.length === 0) {
      $('noMissingSkills').classList.remove('d-none');
      $('skillWarningBox').classList.add('d-none');
    } else {
      $('noMissingSkills').classList.add('d-none');
      $('skillWarningBox').classList.remove('d-none');
      $('skillWarningText').textContent = data.skill_warning || '';
      sm.missing.forEach((m, i) => {
        missingBox.insertAdjacentHTML('beforeend', `
          <span class="skill-badge missing" style="animation-delay:${i * 0.04}s">
            <i class="fa-solid fa-xmark"></i>${escapeHtml(m.skill)}
            <span class="priority-chip ${m.priority}">${m.priority}</span>
          </span>`);
      });
    }
  }

  function renderHealth(health) {
    renderHealthChart(health);
    const details = $('healthDetails');
    const lengthText = { good: 'Good length', too_short: 'Too short', too_long: 'Too long' };
    const lengthIcon = { good: 'checked', too_short: 'warn', too_long: 'warn' };
    const quantStatus = health.quantified_results.status === 'good' ? 'checked' : 'unchecked';
    const verbScore = Math.min(100, Math.round(health.action_verbs.count / 8 * 100));
    const verbState = verbScore >= 60 ? 'checked' : verbScore >= 30 ? 'warn' : 'unchecked';
    const verbLabel = verbScore >= 60 ? `${health.action_verbs.count} strong verbs found` : `Only ${health.action_verbs.count} action verbs found`;

    details.innerHTML = `
      <div class="health-item">
        <i class="fa-solid fa-align-left ${lengthIcon[health.length]}"></i>
        <span>Resume length · <strong>${health.word_count}</strong> words</span>
        <span class="health-label">${lengthText[health.length]}</span>
      </div>
      <div class="health-item">
        <i class="fa-solid fa-address-card ${health.contact.email ? 'checked' : 'unchecked'}"></i>
        <span>Email ${health.contact.email ? 'found' : 'missing'}</span>
        <span class="health-label"><i class="fa-solid fa-phone ms-2 ${health.contact.phone ? 'checked' : 'unchecked'}"></i> ${health.contact.phone ? 'Phone' : 'No phone'}</span>
      </div>
      <div class="health-item">
        <i class="fa-brands fa-linkedin ${health.contact.linkedin ? 'checked' : 'unchecked'}"></i>
        <span>LinkedIn ${health.contact.linkedin ? 'found' : 'missing'}</span>
        <span class="health-label"><i class="fa-brands fa-github ms-2 ${health.contact.github ? 'checked' : 'unchecked'}"></i> ${health.contact.github ? 'GitHub' : 'No GitHub'}</span>
      </div>
      <div class="health-item">
        <i class="fa-solid fa-bolt ${verbState}"></i>
        <span>Action verbs</span>
        <span class="health-label">${verbLabel} · ${verbScore}%</span>
      </div>
      <div class="health-item">
        <i class="fa-solid fa-chart-line ${quantStatus}"></i>
        <span>Quantified results</span>
        <span class="health-label">${health.quantified_results.count} found</span>
      </div>
      ${health.weak_phrases.length ? `
        <div class="health-item">
          <i class="fa-solid fa-triangle-exclamation warn"></i>
          <span>Weak phrasing detected: <em>${escapeHtml(health.weak_phrases.slice(0, 3).join(', '))}</em></span>
        </div>` : ''}
      <p class="text-muted-sub small mb-0 mt-2"><i class="fa-solid fa-circle-info me-1"></i>Contact details are only checked for presence — nothing is shown or stored.</p>`;
  }

  function renderSections(sections) {
    const expected = ['Summary', 'Objective', 'Education', 'Skills', 'Experience', 'Projects', 'Certifications', 'Achievements', 'Contact'];
    const list = $('sectionsList');
    list.innerHTML = '';
    expected.forEach(sec => {
      const found = sections.includes(sec);
      list.insertAdjacentHTML('beforeend', `
        <div class="check-item">
          <i class="fa-solid ${found ? 'fa-circle-check checked' : 'fa-circle-xmark unchecked'}"></i>
          <span class="${found ? '' : 'text-muted-sub'}">${sec}</span>
          ${sec === 'Skills' || sec === 'Experience' ? '<span class="ms-auto text-muted-sub small">recommended</span>' : ''}
        </div>`);
    });
  }

  function renderKeywords(data) {
    const tbody = $('keywordRows');
    tbody.innerHTML = '';
    if (!data.keywords.length) {
      tbody.innerHTML = '<tr><td colspan="4" class="text-muted-sub">No meaningful keywords detected.</td></tr>';
    }
    data.keywords.slice(0, 20).forEach(k => {
      const dot = k.status === 'ok' ? 'status-ok' : k.status === 'warn' ? 'status-warn' : 'status-missing';
      const statusText = k.status === 'ok' ? 'Covered' : k.status === 'warn' ? 'Underused' : 'Missing';
      tbody.insertAdjacentHTML('beforeend', `
        <tr>
          <td class="fw-semibold">${escapeHtml(k.keyword)}</td>
          <td class="text-center">${k.job}</td>
          <td class="text-center">${k.resume}</td>
          <td class="text-center"><span class="status-dot ${dot}" title="${statusText}"></span> <span class="small ms-1">${statusText}</span></td>
        </tr>`);
    });
    $('keywordCoverageValue').textContent = data.keyword_coverage + '%';
    $('keywordCoverageBar').style.width = data.keyword_coverage + '%';
    renderKeywordChart(data.keywords);
  }

  function renderSuggestions(data) {
    const list = $('suggestionsList');
    list.innerHTML = '';
    if (!data.suggestions.length) {
      list.innerHTML = '<p class="text-muted-sub mb-0">No suggestions available.</p>';
    }
    data.suggestions.forEach((s, i) => {
      const icon = s.priority === 'HIGH' ? 'fa-bolt' : s.priority === 'MEDIUM' ? 'fa-list-check' : 'fa-circle-info';
      list.insertAdjacentHTML('beforeend', `
        <div class="suggestion-item" style="animation-delay:${i * 0.05}s">
          <div class="suggestion-icon ${s.priority}"><i class="fa-solid ${icon}"></i></div>
          <div class="suggestion-body">
            <div class="suggestion-cat">${s.priority} &middot; ${escapeHtml(s.category)}</div>
            <div class="suggestion-text">${escapeHtml(s.text)}</div>
          </div>
        </div>`);
    });
    $('suggestionWarning').textContent = data.skill_warning || 'Only add skills you genuinely have experience with.';
  }

  function extractBullets(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const bullets = [];
    for (const line of lines) {
      const cleaned = line.replace(/^[-*•·▪–]\s*/, '').replace(/^[0-9]+[.)]\s*/, '').trim();
      if (cleaned.length >= 25 && cleaned.length <= 260 && !/^[A-Z][\w\s/&-]*:?\s*$/.test(cleaned)) {
        bullets.push(cleaned);
      }
      if (bullets.length >= 12) break;
    }
    return bullets;
  }

  function renderBullets(resumeText) {
    const list = $('bulletsList');
    list.innerHTML = '';
    const bullets = extractBullets(resumeText);
    if (!bullets.length) {
      $('noBullets').classList.remove('d-none');
      return;
    }
    $('noBullets').classList.add('d-none');
    bullets.forEach((b, i) => {
      list.insertAdjacentHTML('beforeend', `
        <div class="bullet-item">
          <div class="bullet-top">
            <p class="bullet-text mb-0">${escapeHtml(b)}</p>
            <button class="bullet-improve" data-index="${i}"><i class="fa-solid fa-wand-magic-sparkles me-1"></i>Improve with Gemini</button>
          </div>
          <div class="bullet-result d-none" id="bulletResult${i}"></div>
        </div>`);
    });
    list.querySelectorAll('.bullet-improve').forEach(btn => {
      btn.addEventListener('click', () => improveBullet(Number(btn.dataset.index), bullets[Number(btn.dataset.index)], btn));
    });
  }

  /* ---------------- Gemini features ---------------- */
  async function postJSON(url, payload) {
    const response = await fetch(`${API_BASE}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!data.success) throw new Error(data.error || 'Request failed.');
    return data;
  }

  async function runGemini(url, payload, loadingText) {
    if (!current) {
      showToast('Run an analysis first so the AI coach has your resume.', 'error');
      return;
    }
    setLoading(true, loadingText);
    try {
      return await postJSON(url, payload);
    } finally {
      setLoading(false);
    }
  }

  async function aiReview() {
    try {
      const data = await runGemini('/api/ai-review', { resume_text: resumeText, job_description: jobDesc }, ANALYSIS_TEXT.aiReview);
      showAIOutput(data.review);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function interviewQuestions() {
    try {
      const data = await runGemini('/api/interview-questions', { resume_text: resumeText, job_description: jobDesc }, ANALYSIS_TEXT.interview);
      showAIOutput(data.questions, 'Interview Prep');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function showAIOutput(markdown, title) {
    $('aiBody').innerHTML = renderMarkdown(markdown);
    if (title) {
      const label = $('aiOutput').querySelector('.ai-label');
      label.innerHTML = `<i class="fa-brands fa-google me-2"></i>${escapeHtml(title)}`;
    } else {
      $('aiOutput').querySelector('.ai-label').innerHTML = '<i class="fa-brands fa-google me-2"></i>Gemini Response';
    }
    $('aiOutput').classList.remove('d-none');
    $('aiOutput').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function improveBullet(index, bullet, btn) {
    const box = $('bulletResult' + index);
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>Improving...';
    box.classList.remove('d-none');
    box.innerHTML = '<div class="res-text"><span class="res-label">Improving</span><br>Asking Gemini to rewrite this bullet...</div>';
    try {
      const data = await postJSON('/api/improve-bullet', { resume_text: resumeText, bullet });
      if (data.raw) {
        box.innerHTML = `<div class="res-text">${renderMarkdown(data.raw)}</div>`;
      } else {
        const whyHtml = data.why
          ? data.why.split(/\r?\n/).map(l => l.replace(/^[-*]\s*/, '')).filter(Boolean).map(l => `<li>${escapeHtml(l)}</li>`).join('')
          : '<li class="text-muted-sub">No reasons provided.</li>';
        box.innerHTML = `
          <div class="res-label">Original</div>
          <div class="res-text res-orig">${escapeHtml(data.original)}</div>
          <div class="res-label">Improved</div>
          <div class="res-text" style="color:#a7f3d0">${escapeHtml(data.improved)}</div>
          <div class="res-label">Why it is better</div>
          <ul>${whyHtml}</ul>`;
      }
    } catch (err) {
      box.innerHTML = `<div class="res-text text-danger"><i class="fa-solid fa-circle-exclamation me-1"></i>${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles me-1"></i>Improve with Gemini';
    }
  }

  /* ---------------- Mini markdown renderer ---------------- */
  function renderMarkdown(md) {
    const lines = String(md || '').split(/\r?\n/);
    let html = '';
    let inList = false;
    const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };

    lines.forEach(line => {
      const raw = line.trim();
      let esc = escapeHtml(raw);
      if (/^###\s+/.test(raw)) { closeList(); html += `<h4>${esc.slice(4)}</h4>`; return; }
      if (/^##\s+/.test(raw)) { closeList(); html += `<h3>${esc.slice(3)}</h3>`; return; }
      if (/^#\s+/.test(raw)) { closeList(); html += `<h3>${esc.slice(2)}</h3>`; return; }
      if (/^[-*]\s+/.test(raw)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${esc.slice(2)}</li>`;
        return;
      }
      if (/^\d+[.)]\s+/.test(raw)) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += `<li>${esc.replace(/^\d+[.)]\s+/, '')}</li>`;
        return;
      }
      if (!raw) { closeList(); return; }
      closeList();
      html += `<p>${esc}</p>`;
    });
    closeList();
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    return html;
  }

  /* ---------------- Report ---------------- */
  function buildReport() {
    const d = current;
    const status = matchStatus(d.score);
    const breakdown = d.score_breakdown.components;
    const labelMap = {
      skill_match: 'Skill Match', resume_health: 'Resume Health',
      keyword_coverage: 'Keyword Coverage', sections: 'Sections', impact: 'Impact Quality',
    };
    const fmt = v => v == null ? 'N/A' : v + '%';
    const color = scoreColor(d.score);

    const matched = d.skill_match.matched.map(m => `<li>✓ ${escapeHtml(m.skill)}</li>`).join('') || '<li>None</li>';
    const missing = d.skill_match.missing.map(m => `<li>✗ ${escapeHtml(m.skill)} <small>(${m.priority})</small></li>`).join('') || '<li>None — all required skills covered</li>';
    const sections = Object.keys(d.health.sections).map(s => `<li>✓ ${s}</li>`).join('') || '<li>None detected</li>';
    const keywords = d.keywords.slice(0, 15).map(k => `
      <tr><td>${escapeHtml(k.keyword)}</td><td class="ta-c">${k.job}</td><td class="ta-c">${k.resume}</td>
      <td class="ta-c">${k.status === 'ok' ? 'Covered' : k.status === 'warn' ? 'Underused' : 'Missing'}</td></tr>`).join('');
    const suggestions = d.suggestions.map(s => `<li><strong>[${s.priority}] ${escapeHtml(s.category)}:</strong> ${escapeHtml(s.text)}</li>`).join('') || '<li>No suggestions</li>';
    const health = d.health;

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Resume Analysis Report</title>
<style>
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #1a2233; margin: 0; padding: 40px; line-height: 1.55; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  h2 { font-size: 17px; margin: 26px 0 10px; border-bottom: 2px solid #6366f1; padding-bottom: 6px; }
  .muted { color: #6b7280; font-size: 13px; }
  .score { display: inline-block; margin: 16px 0; }
  .score b { font-size: 52px; color: ${color}; }
  .status { background: ${color}; color: #fff; padding: 4px 14px; border-radius: 999px; font-size: 13px; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
  .cell { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px; }
  .cell b { display: block; font-size: 20px; }
  .cell span { font-size: 12px; color: #6b7280; }
  ul { margin: 4px 0; padding-left: 20px; }
  li { margin: 3px 0; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { border: 1px solid #e5e7eb; padding: 7px 10px; text-align: left; }
  th { background: #f3f4f6; }
  .ta-c { text-align: center; }
  .foot { margin-top: 30px; font-size: 12px; color: #9ca3af; border-top: 1px solid #e5e7eb; padding-top: 12px; }
  @media print { body { padding: 10mm; } button { display: none; } }
</style>
</head>
<body>
  <button onclick="window.print()" style="padding:10px 18px;border-radius:8px;border:1px solid #6366f1;background:#6366f1;color:#fff;font-weight:600;cursor:pointer;">Print / Save as PDF</button>
  <h1>AI Resume Analyzer &amp; ATS Optimizer</h1>
  <p class="muted">Analysis report generated ${new Date().toLocaleString()} &middot; Rule-based scoring &middot; No data stored</p>

  <div class="score">ATS Match Score <b>${d.score}</b> / 100 <span class="status">${escapeHtml(status)}</span></div>

  <h2>Score Breakdown</h2>
  <div class="grid">
    ${Object.keys(labelMap).map(k => `<div class="cell"><b>${fmt(components[k])}</b><span>${labelMap[k]}</span></div>`).join('')}
  </div>

  <h2>Skill Match</h2>
  <p class="muted">${d.skill_match.matched_count} of ${d.skill_match.total_required} required skills found (${d.skill_match.percent == null ? 'N/A' : d.skill_match.percent + '%'}).</p>
  <p><strong>Matched</strong></p><ul>${matched}</ul>
  <p><strong>Missing</strong></p><ul>${missing}</ul>
  <p class="muted">${escapeHtml(d.skill_warning || '')}</p>

  <h2>Resume Health</h2>
  <ul>
    <li>Word count: <strong>${health.word_count}</strong> — ${health.length.replace('_', ' ')}</li>
    <li>Contact: Email ${health.contact.email ? '✓' : '✗'} · Phone ${health.contact.phone ? '✓' : '✗'} · LinkedIn ${health.contact.linkedin ? '✓' : '✗'} · GitHub ${health.contact.github ? '✓' : '✗'}</li>
    <li>Action verbs: <strong>${health.action_verbs.count}</strong> found</li>
    <li>Quantified results: <strong>${health.quantified_results.count}</strong> found</li>
    ${health.weak_phrases.length ? `<li>Weak phrases detected: ${escapeHtml(health.weak_phrases.join(', '))}</li>` : ''}
  </ul>

  <h2>Sections Detected</h2>
  <ul>${sections}</ul>

  <h2>Keyword Coverage (${d.keyword_coverage}%)</h2>
  <table>
    <thead><tr><th>Keyword</th><th class="ta-c">Job</th><th class="ta-c">Resume</th><th class="ta-c">Status</th></tr></thead>
    <tbody>${keywords}</tbody>
  </table>

  <h2>Prioritized Suggestions</h2>
  <ul>${suggestions}</ul>

  <h2>AI Resume Coach</h2>
  <p>${$('aiBody').innerHTML ? 'The Gemini AI review is shown on the dashboard and can be printed from the application window.' : 'No AI review requested yet.'}</p>

  <div class="foot">Generated locally by the Resume Analyzer. Your resume and job description were processed in memory and are not stored.</div>
</body>
</html>`;
    return html;
  }

  function downloadReport() {
    if (!current) {
      showToast('Run an analysis first.', 'error');
      return;
    }
    const win = window.open('', '_blank');
    if (!win) {
      showToast('Pop-up blocked. Allow pop-ups to download the report.', 'error');
      return;
    }
    win.document.open();
    win.document.write(buildReport());
    win.document.close();
  }

  /* ---------------- Reset ---------------- */
  function resetAll() {
    current = null;
    selectedFile = null;
    $('resumeFile').value = '';
    $('resumeText').value = '';
    $('resumeTextPaste').value = '';
    $('jobDesc').value = '';
    $('fileChip').classList.add('d-none');
    $('dropzone').classList.remove('d-none');
    $('results').classList.add('d-none');
    $('aiOutput').classList.add('d-none');
    Object.keys(charts).forEach(k => destroyChart(k));
    setTab('upload');
    refreshAnalyzeState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- Event wiring ---------------- */
  function init() {
    $('tabUploadBtn').addEventListener('click', () => setTab('upload'));
    $('tabPasteBtn').addEventListener('click', () => setTab('paste'));

    const fileInput = $('resumeFile');
    const dropzone = $('dropzone');
    dropzone.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
    });
    ['dragover', 'dragenter'].forEach(evt => dropzone.addEventListener(evt, e => {
      e.preventDefault(); dropzone.classList.add('dragover');
    }));
    ['dragleave', 'drop'].forEach(evt => dropzone.addEventListener(evt, e => {
      e.preventDefault(); dropzone.classList.remove('dragover');
    }));
    dropzone.addEventListener('drop', e => {
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });
    $('fileRemove').addEventListener('click', removeFile);

    ['resumeText', 'resumeTextPaste', 'jobDesc'].forEach(id => {
      $(id).addEventListener('input', refreshAnalyzeState);
    });

    $('analyzeBtn').addEventListener('click', analyze);
    $('reanalyzeBtn').addEventListener('click', resetAll);
    $('reportBtn').addEventListener('click', downloadReport);
    $('aiReviewBtn').addEventListener('click', aiReview);
    $('interviewBtn').addEventListener('click', interviewQuestions);
    $('aiCloseBtn').addEventListener('click', () => $('aiOutput').classList.add('d-none'));

    refreshAnalyzeState();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
