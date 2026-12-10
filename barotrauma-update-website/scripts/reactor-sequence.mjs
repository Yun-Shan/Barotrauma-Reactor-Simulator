import { gameRepository } from './catalog.mjs';
import { escape, panel } from './render.mjs';

// One powered manual update after the grid has settled. Keep the same starting
// state in all releases so only the order of the reactor operations changes.
const dt = 1 / 60;
const start = 30;
const target = 60;
const followTarget = value => value + (target - value) * dt;
const first = followTarget(start);
const second = followTarget(first);
function nextTemperature(fission, turbine) {
  const heat = 2 * fission; // Available fuel 100, no manual heat boost.
  const difference = heat - turbine - start;
  return start + Math.sign(difference) * Math.min(Math.abs(difference), 10 * dt);
}

const ports = [
  ['power_value_out', '输出功率'], ['load_value_out', '电网负载'],
  ['fuel_out', '可用燃料'], ['fuel_percentage_left', '剩余燃料耐久'],
  ['temperature_out', '温度'], ['meltdown_warning', '过热告警'],
];
const gridSignals = ports.slice(0, 4).map(([port]) => port);
const snapshots = {
  initial: [start, start, start],
  oldAdjusted: [first, first, nextTemperature(start, start)],
  first: [first, first, start],
  heated: [first, first, nextTemperature(first, first)],
  final: [first, second, nextTemperature(first, first)],
};
const step = (name, note, state, signals = []) => ({ name, note, state, signals });
const releases = [
  { version: '1.15.38.1', steps: [
    step('确定目标', '开启自动控温时先调目标。本例用手动控制，裂变与涡轮目标均保持 60%。', 'initial'),
    step('调裂变和涡轮', '实际裂变率与涡轮都由 30% 向目标移动到 30.50%，本轮各调节一次。', 'first'),
    step('发功率和燃料', '结算燃料后依次发出四路信号。功率与负载取自电网，剩余耐久取各燃料棒之和。', 'first', gridSignals),
    step('处理线控', '若收到新的接线目标，先更新目标，下一轮再改变实际裂变率和涡轮输出。', 'first'),
    step('算温度', '用本轮更新后的实际裂变率和涡轮输出来算温度。本例升至约 30.17%。', 'heated'),
    step('发温度', '端口将未四舍五入的温度乘 100 后取整，本例发出 3016。', 'heated', ['temperature_out']),
    step('查过热', '发完温度后检查过热、起火和熔毁。本例低于告警门槛，告警端口发出 0。', 'heated', ['meltdown_warning']),
  ] },
  { version: '1.15.36.0', steps: [
    step('确定目标', '开启自动控温时先调目标。本例用手动控制，裂变与涡轮目标均保持 60%。', 'initial'),
    step('首次调节', '实际裂变率与涡轮分别向目标靠近一次，都从 30% 到 30.50%。', 'first'),
    step('发功率和燃料', '结算燃料后依次发出四路信号。功率与负载取自电网，剩余耐久取各燃料棒之和。', 'first', gridSignals),
    step('处理线控', '若有有效接线指令，现在才调整目标。新裂变目标要等下一轮，涡轮目标本轮还有一次机会生效。', 'first'),
    step('算温度', '用首次调节后的裂变率和涡轮输出算温度。本例温度升至约 30.17%，此刻还没有发出温度信号。', 'heated'),
    step('再调涡轮', '只有涡轮再次向目标靠近，升到约 30.99%。本轮温度已经算好。', 'final'),
    step('发温度', '端口发送本轮温度乘 100 后的整数，按未四舍五入的温度取整，本例发出 3016。', 'final', ['temperature_out']),
    step('查过热', '发完温度后检查过热、起火和熔毁。本例低于告警门槛，告警端口发出 0。', 'final', ['meltdown_warning']),
  ] },
  { version: '1.13.5.0', steps: [
    step('处理线控', '先按有效接线指令调整目标。本例目标保持 60%。', 'initial'),
    step('算温度', '用进入本轮时的实际裂变率与涡轮输出（均为 30%）计算。产热和冷却相抵后的目标温度也是 30%。', 'initial'),
    step('调裂变和涡轮', '两者各向目标靠近一次，到 30.50%。这次调整赶不上本轮的温度计算。', 'oldAdjusted'),
    step('控温与燃料', '普通自动控温在实际值调节之后执行，随后结算燃料。本例保持手动模式。', 'oldAdjusted'),
    step('发温度', '旧版先发温度。本例温度保持 30%，端口值为 3000。', 'oldAdjusted', ['temperature_out']),
    step('发功率和燃料', '温度之后，才依次发功率、负载、可用燃料和剩余燃料耐久。', 'oldAdjusted', gridSignals),
    step('查过热', '各项读数发完后再检查过热、起火和熔毁。本例告警端口发出 0。', 'oldAdjusted', ['meltdown_warning']),
  ] },
];

function stepList({ version, steps }) {
  return `<div class="rs-release" data-version="${version}">
    <h4 class="rs-static">版本 ${version}</h4><ol class="rs-steps">${steps.map(({ name, note, state, signals }) => {
      const values = snapshots[state].map(value => value.toFixed(2));
      return `<li data-values="${values.join(',')}" data-temperature-out="${Math.trunc(snapshots[state][2] * 100)}" data-signals="${signals.join(',')}">
        <strong>${escape(name)}</strong><span class="rs-description">${escape(note)}</span>
        ${signals.length ? `<small class="rs-static">${signals.map(port => `<code>${port}</code>`).join(' → ')}</small>` : ''}
      </li>`;
    }).join('')}</ol></div>`;
}

export function reactorSequence() {
  const path = 'Barotrauma/BarotraumaShared/SharedSource/Items/Components/Machines/';
  const current = `${gameRepository}/de22774ea772087b3d97247454d5c374cb83a01f/${path}`;
  const old = `${gameRepository}/5332d91fe05e051db61360136b317389b5f5e3f3/${path}Reactor.cs`;
  return panel('功率、燃料与温度的发送顺序', `<div class="reactor-sequence" data-reactor-sequence>
    <p class="rs-conclusion">免费伙伴更新将功率、燃料信号移到温度之前。1.15.38.1 保留这个顺序，并把每轮的涡轮调节由两次减为一次。</p>
    <div class="rs-tools" hidden><label>版本 <select data-rs-version>${releases.map(({ version }) => `<option>${version}</option>`).join('')}</select></label>
      <div class="rs-transport"><button type="button" data-rs-prev>上一步</button><button type="button" data-rs-play>播放</button><button type="button" data-rs-next>下一步</button></div>
    </div>
    ${releases.map(stepList).join('')}
    <div class="rs-stage" hidden>
      <div class="rs-machine"><strong>反应堆实际值</strong><dl>${['裂变率','涡轮输出','温度'].map(name => `<div><dt>${name}</dt><dd data-rs-meter><b>30.00%</b><i aria-hidden="true"></i></dd></div>`).join('')}</dl></div>
      <ul class="rs-ports" aria-label="本轮信号发送情况">${ports.map(([port, label]) => `<li data-port="${port}"><i class="rs-wire" aria-hidden="true"></i><span><strong>${label}</strong><code>${port}</code></span><b data-status>待发</b></li>`).join('')}</ul>
    </div>
    <p class="rs-caption" aria-live="polite" aria-atomic="true" hidden><b data-rs-count></b> <span data-rs-caption></span></p>
    <p class="chart-note">各版本均按每轮 1/60 游戏秒计算。初始裂变率、涡轮和温度均为 30%，手动设定两个目标为 60%，可用燃料 100，无额外加热。动画放慢了各步间隔。</p>
    <div class="rs-sources"><a href="${old}#L389-L395">1.13.5.0 发送端口</a><a href="${current}ReactorBase.cs#L192-L251">1.15.38.1 功率与燃料</a><a href="${current}Reactor.cs#L150-L222">1.15.38.1 线控与温度</a></div>
  </div>`, 'rs-panel');
}

export function reactorControlsNotes() {
  return `<div class="rs-calculation"><p>目标固定时，每调节一次，剩余差距乘以 <code>1 − Δt</code>。每秒 60 轮时，1.15.36.0 每轮两次合计补上约 3.31% 的差距，1.15.38.1 一次补上约 1.67%。</p>
    <details class="reading-notes"><summary>机器人值守与燃料补给</summary><div class="table-scroll" tabindex="0" role="region" aria-label="机器人值守变化"><table>
      <thead><tr><th scope="col">条件</th><th scope="col">1.15.38.1 的处理</th></tr></thead><tbody>
      <tr><th scope="row">最近操作者是机器人</th><td>自动控温的调节速度计入操作成功度。</td></tr>
      <tr><th scope="row">反应堆已开、裂变率 &gt; 1</th><td>自主开机任务优先级降为 0。旧版还要求自动控温已开。</td></tr>
      <tr><th scope="row">接手反应堆</th><td>保留已开启的自动控温，强制接管才关闭。换下的空棒及多余燃料会尝试收好。</td></tr>
      <tr><th scope="row">「为设备补充燃料」(Refuel Devices)</th><td>可经情境指令或由机器人自主给带 <code>refuelableitem</code> 标签的设备换燃料，「酒精发电机」(Ethanol Power Generator)也适用。剩余耐久 ≤ 0.1 视为空。</td></tr>
      </tbody></table></div></details></div>`;
}
