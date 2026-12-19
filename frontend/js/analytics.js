async function initAnalyticsPage(){
  const el = document.getElementById("page-content");
  el.innerHTML = loadingHtml("Crunching fleet analytics...");
  try {
    const a = await Api.analytics();
    el.innerHTML = `
      <div class="grid grid-4 mb-16">
        <div class="card"><div class="sc-label">Total Anomalies</div><div class="sc-value">${a.anomaly_count}</div></div>
        <div class="card"><div class="sc-label">Maintenance Cost</div><div class="sc-value" style="font-size:20px">${fmtMoney(a.maintenance_cost_total)}</div></div>
        <div class="card"><div class="sc-label">Downtime</div><div class="sc-value">${Math.round(a.downtime_total_hours)}h</div></div>
        <div class="card"><div class="sc-label">Failure Events</div><div class="sc-value">${a.failure_count}</div></div>
      </div>
      <div class="grid grid-2 mb-16">
        <div class="card"><div class="card-title">Risk Distribution</div><div class="chart-box"><canvas id="ch-risk"></canvas></div></div>
        <div class="card"><div class="card-title">Machine Health (Latest)</div><div class="chart-box"><canvas id="ch-health"></canvas></div></div>
      </div>
      <div class="card">
        <div class="card-title">Machine Health Over Time</div>
        <div class="chart-box" style="height:280px"><canvas id="ch-health-time"></canvas></div>
      </div>
    `;
    renderRiskChart(a.risk_distribution);
    renderHealthBarChart(a.health_distribution);
    renderHealthOverTime(a.health_over_time);
  } catch (err) {
    el.innerHTML = emptyHtml("Couldn't load analytics", err.message);
  }
}

function renderRiskChart(dist){
  new Chart(document.getElementById("ch-risk"), {
    type: "doughnut",
    data: {
      labels: Object.keys(dist),
      datasets: [{ data: Object.values(dist), backgroundColor: ["#FFFFFF","#8A8D93","#991B1B","#C8102E"], borderColor:"#0B0B0C", borderWidth:2 }]
    },
    options: { plugins:{ legend:{ position:"bottom", labels:{ color:"#FFFFFF" } } } }
  });
}

function renderHealthBarChart(dist){
  new Chart(document.getElementById("ch-health"), {
    type: "bar",
    data: {
      labels: dist.map(d => d.machine_id),
      datasets: [{ label: "Health %", data: dist.map(d => d.health_score), backgroundColor: "#C8102E", borderRadius:6 }]
    },
    options: {
      plugins:{ legend:{ display:false } },
      scales:{ x:{ ticks:{ color:"#FFFFFF" }, grid:{ display:false } }, y:{ min:0, max:100, ticks:{ color:"#FFFFFF" }, grid:{ color:"rgba(138,141,147,0.20)" } } }
    }
  });
}

function renderHealthOverTime(byMachine){
  const colors = ["#FFFFFF","#8A8D93","#C8102E","#D4D4D8","#FF4D6D"];
  const datasets = Object.entries(byMachine).map(([machineId, points], i) => ({
    label: machineId,
    data: points.map(p => p.health_score),
    borderColor: colors[i % colors.length],
    backgroundColor: "transparent",
    tension: 0.3,
    pointRadius: 0,
    borderWidth: 2,
  }));
  const maxLen = Math.max(0, ...Object.values(byMachine).map(p => p.length));
  new Chart(document.getElementById("ch-health-time"), {
    type: "line",
    data: { labels: Array.from({length:maxLen}, (_,i)=>`#${i+1}`), datasets },
    options: {
      plugins:{ legend:{ position:"bottom", labels:{ color:"#FFFFFF" } } },
      scales:{ x:{ ticks:{ color:"#FFFFFF" }, grid:{ color:"rgba(138,141,147,0.20)" } }, y:{ ticks:{ color:"#FFFFFF" }, grid:{ color:"rgba(138,141,147,0.20)" } } }
    }
  });
}
