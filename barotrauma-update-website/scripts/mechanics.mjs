import { cropNames } from './catalog.mjs';
import { escape, panel, topicUrl } from './render.mjs';
import { gardeningRecipes } from './farming-visuals.mjs';
import { cropScreens } from './screens.mjs';
import { reactorSequence } from './reactor-sequence.mjs';

const note = (text) => `<p class="chart-note">${escape(text)}</p>`;
const legend = (a,b) => `<div class="mx-key"><span><i></i>${a}</span><span><i></i>${b}</span></div>`;
const controls = (content) => `<div class="mx-controls" data-mx-controls hidden>${content}</div>`;

function table(title, headings, rows, caption) {
  const cells = rows.map(([label, ...values]) => `<tr><th scope="row">${escape(label)}</th>${values.map(value => `<td>${escape(value)}</td>`).join('')}</tr>`).join('');
  return panel(title, `<div class="mx-table"><table><caption class="sr-only">${escape(title)}</caption><thead><tr>${headings.map(label => `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead><tbody>${cells}</tbody></table></div>${caption ? note(caption) : ''}`, 'mx-panel');
}

function signals() {
  return `<p>等于组件和大于组件的两侧都能预设固定值。每侧优先读有效信号，过期后改用该侧固定值，再没有才沿用上次读数。两侧都只剩旧读数时，组件停止比较。</p>` + panel('大于组件的固定阈值示例', `<div data-mx="signal">
    ${controls(`<label>输入情况 <select data-mx-mode><option>尚未收到读数</option><option>收到读数 61</option><option>读数停更</option><option>停更且清除阈值</option></select></label>`)}
    <div class="mx-wiring">
      <div class="mx-inputs"><div><small data-mx-source>第一侧 · 默认值</small><strong data-mx-left>0</strong></div><div><small data-mx-right-label>第二侧 · 固定值</small><strong data-mx-right>50</strong></div></div>
      <b class="mx-gate"><span aria-hidden="true">&gt;</span><small>大于组件</small></b><div class="mx-terminal"><small>本次判定</small><strong data-mx-result>假</strong></div>
    </div><p class="chart-note" data-mx-note>第一侧未设置固定值，也未收到过读数，大于组件先按 0 比较。第二侧的阈值为 50。</p>
  </div>`, 'mx-panel');
}

function plot(draw, alt, labels) {
  return `<svg class="mx-plot" role="img" aria-label="${escape(alt)}" viewBox="0 0 384 148">
    <g class="mx-grid"><path d="M37 10H364M37 63H364M37 116H364M37 10V116"/></g>
    <g class="mx-axis"><text x="30" y="14" text-anchor="end">100%</text><text x="30" y="67" text-anchor="end">50%</text><text x="30" y="119" text-anchor="end">0%</text>
    ${labels.map(([position, label]) => `<text x="${position}" y="138" text-anchor="middle">${escape(label)}</text>`).join('')}</g>
    ${draw}</svg>`;
}

function wireViewport() {
  return panel('镜头边缘的导线', `<div data-mx="wire">
    <svg class="mx-wire-scene" role="img" aria-label="虚线矩形圈出整根导线，实线矩形标出镜头视口。下方读数显示锚点和导线相对于视口的位置。" viewBox="0 0 380 112">
      <defs><pattern id="mx-wire-grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 16V0H16" fill="none" stroke="var(--line)" stroke-width=".6"/></pattern></defs>
      <rect width="380" height="112" fill="url(#mx-wire-grid)"/>
      <rect class="mx-camera" x="100" y="6" width="110" height="100"/>
      <path class="mx-wire-bounds" d="M42 35H202V82H42Z"/>
      <path class="mx-wire-path" d="M42 74H85L125 35H160V82H202"/>
      <circle class="mx-wire-anchor" cx="42" cy="74" r="4"/>
      <text class="mx-wire-label" x="27" y="98">锚点</text><text class="mx-camera-label" x="107" y="21">视口</text>
    </svg>
    ${controls('<label>移动视口 <input data-mx-range type="range" min="0" max="270" value="100" step="1"></label>')}
    <div class="mx-values"><span>锚点 <b data-mx-anchor>在画外</b></span><span>边界判定 <b data-mx-visible>与视口相交，允许绘制</b></span></div>
    ${note('虚线框包含所有拐点。计入绘制偏移后，只要框还在视口内露出一部分，锚点出屏也能画线。正在铺的线始终绘制。')}
    </div>`, 'mx-panel');
}

function radioLoss() {
  const draw = '<path class="mx-old-line" d="M37 116H135V84.2L364 10"/><path class="mx-new-line" d="M37 116H135L364 10"/>';
  return panel('无线聊天 · 单个字符被替换的概率', legend('旧版', '新版') + plot(draw, '衰减刚过 0.3 时旧版有约 30% 的概率替换字符，新版从 0% 起算。衰减为 1 时均为 100%。', [[37,'0'],[135,'0.3'],[250,'0.65'],[364,'1']]) + note('横轴为信号衰减。衰减值 0.65 时，字符替换概率由 65% 降到 50%。'), 'mx-panel');
}

function circuits() {
  return {
    '等于组件equals-component与大于组件greater-component的固定值': signals(),
    '可写的错误输出假输出false-output': `<p>七种逻辑组件新增 <code>set_falseoutput</code> 端口。写入只改设置。常规判定为假时，填 <code>0</code> 会发出字符 <code>0</code>，留空则不发信号。</p>`,
    '回收线导线渲染与配电箱circuit-box': `<p>从配电箱回收的导线重新装备后，接好两端就会退出物品栏，放下导线导致连接断开的故障已修复。</p>` + wireViewport(),
    '对接反馈与接线权限': `<p>两端导线接通、舱门就绪后，两个对接口才从 <code>on_dock</code> 发出 <code>1</code>。用这个信号立即切换对接，也不会打断本次锁定。</p>`,
    '传感器按钮与信号派发': radioLoss(),
  };
}

function turbine() {
  const response = (frame, passes) => 100 * (1 - (1 - 1/60) ** (frame * passes));
  const path = passes => Array.from({length:121}, (_,frame) => `${frame ? 'L' : 'M'}${(37 + 327*frame/120).toFixed(2)} ${(116 - 1.06*response(frame, passes)).toFixed(2)}`).join('');
  const draw = `<path class="mx-old-line" d="${path(1)}"/><path class="mx-new-line" d="${path(2)}"/><g data-mx-marker><path class="mx-guide" d="M200.5 10V116"/><circle class="mx-old-dot" cx="200.5" cy="${116-1.06*response(60,1)}" r="4"/><circle class="mx-new-dot" cx="200.5" cy="${116-1.06*response(60,2)}" r="4"/></g>`;
  return panel('涡轮目标从 0 调到 100% 后的响应', `<div data-mx="turbine">${legend('旧版 · 每轮调一次','新版 · 每轮调两次')}
    ${plot(draw,'目标固定在 100%，每秒更新 60 次。一秒后旧版涡轮输出达到 63.5%，新版达到 86.7%。',[[37,'0 秒'],[201,'1 秒'],[364,'2 秒']])}
    <div class="mx-values"><span>经过 <b data-mx-time>1.00 秒</b></span><span>旧版 <b data-mx-old>63.5%</b></span><span>新版 <b data-mx-new>86.7%</b></span></div>
    ${controls('<label>观察时刻 <input type="range" min="0" max="120" value="60" step="1" data-mx-range></label><button type="button" data-mx-play>播放 2 秒</button>')}
    ${note('按每游戏秒 60 次更新、目标保持 100% 计算。')}</div>`, 'mx-panel');
}

function power() {
  return {
    '帧内顺序': reactorSequence() + turbine(),
    '无燃料升温修复': table('请求手动加热 10 点时的热量', ['本轮裂变热','旧版总热量','新版总热量'], [['0','10','0'],['4','14','8'],['12','22','22']], '新版额外加热最多等于本轮裂变热。燃料耗尽、裂变热降到 0 后，手动加热也不会继续升温。'),
    '水管阀门pipe-valve与泵': table('阀门状态与关联泵', ['项目','旧版','新版'], [['阀门面板','锁定','可接线读取开闭状态'],['开启指示灯','蓝色','绿色'],['刚换关卡就关阀','泵可能继续运行','关阀时禁用关联的泵']], '载入旧存档时，已有阀门的接线面板也会解锁。'),
    '电池分配器与-npc-船网': table('新增船体的超级电容器配置', ['船体','数量','充电旋钮'], [['NPC 专用儒艮级、逆戟鲸级、座头鲸级','各 2 只','70%'],['矿骡','1 只','40%']], '在满充电需求下，前三艘的每只超级电容器按 70% 旋钮设置计算，充电功率为 490 kW。'),
    '炮塔电磁线圈放电线圈electrical-discharge-coil与推力': `<p>炮塔在发射前就记下这发弹药的耗电、充能和装填倍率。盒里最后一发打完，装填仍沿用它的倍率。</p>`,
    '引擎engine和导航控制': table('推力方向与反推范围', ['条件','推力'], [['新建普通引擎','默认跟随引擎朝向'],['载入 1.15 之前保存的船体','默认保留水平推力方向'],['允许反推','目标范围 −100 至 100'],['关闭反推','目标范围 0 至 100']]),
    '状态监控器status-monitor与声呐': `<p>状态监控器的武器视图现在跟随实际炮管角度，失电后停在最后一次有电时的角度。开火时炮管短暂变橙，随后在 0.1 秒内恢复原来的状态色。</p>`,
  };
}

function light() {
  return panel('生长灯的照度与遮挡', `<div data-mx="light">
    <p>烟草藤至少需要 15 点照度，水生酵母菌最多耐受 5 点。</p>
    <div class="mx-light-stage" aria-hidden="true"><i class="mx-lamp">☀</i><i class="mx-beam"></i><i class="mx-wall"></i><span class="mx-sample">测光点</span></div>
    ${controls('<label>灯与测光点的距离 <input data-mx-range type="range" min="0" max="500" step="5" value="250"></label><label><input data-mx-wall type="checkbox"> 遮挡光线</label>')}
    <div class="mx-values"><span>距离 <b data-mx-distance>250</b></span><span>照度 <b data-mx-light>50</b></span></div>
    <div class="mx-specimens"><span>烟草藤 <b data-mx-tobacco>光照达标</b></span><span>水生酵母菌 <b data-mx-yeast>光照过强</b></span></div>
    ${note('图中只有一盏同艇的生长灯。无遮挡时，照度从灯旁的 100 均匀降到距离 500 处的 0。取各藤格的平均位置测光，未长藤则取槽位。')}</div>`, 'mx-panel');
}

function products(base) {
  const lanes = [['舱室内（有无背景板均同）','留在原地',false],['舱室外，同艇可附着背景板上','随艇移动',true],['舱室外，没有背景板','留在原地',false]];
  return panel('潜艇移动后的箱体与未采集药材', `<div data-mx="attachment" class="mx-moving" data-moved="true">
    <div class="mx-key mx-boat-key"><span><i></i>种植箱</span><span><i></i>未采集产物</span></div>
    <div class="mx-tracks">${lanes.map(([condition,result,attached])=>`<div class="mx-track-row"><span>${condition}</span><div class="mx-track" aria-hidden="true"><i class="mx-box"></i><i class="mx-fruit ${attached?'mx-bound':''}"></i></div><b>${result}</b></div>`).join('')}</div>
    ${controls('<button type="button" data-mx-move>回到生成时</button><span data-mx-position aria-live="polite">船已右移 200 像素</span>')}
    ${note('离站时，只有已归属玩家艇的未采集产物会随艇保存，下一回合继续附着。联机以服务端的归属为准。')}<p><a href="${topicUrl('sites', base)}">各艘原版潜艇的舱外摆箱与补肥位置</a></p>
    </div>`, 'mx-panel');
}

function fruitMix() {
  return `<p>爆弹石榴满株有 24 格，第 8 格就开始计时。长满后每 11 轮有 2.2% 的机会结果。抽中后，健康越高越容易出普通果。</p>` + panel('已经结果时，普通与突变爆弹石榴的概率', legend('普通爆弹石榴','突变爆弹石榴') + `<div class="mx-stack-rows">${[['旧版',95],['新版 · 低健康端',70],['新版 · 健康 50%',84],['新版 · 满健康',98]].map(([name,val])=>`<div><span>${name}</span><i aria-hidden="true" style="--share:${val}%"></i><b>${val}% / ${100-val}%</b></div>`).join('')}</div>`, 'mx-panel');
}

function cropProfile(crops, base) {
  const records = crops.records.map(({id, new: item}) => ({
    id, name:cropNames[id], water:item.waterPercent, fertilizer:item.fertilizerPercent, light:item.light ?? [0,100],
    health:item.fullyGrownHealth, vines:item.fullyGrownHealth/item.healthPerVine, seconds:item.approxDefaultSecondsPerUninterruptedGrowthAttempt,
  }));
  const first = records[0];
  const metrics = [['水位','water','%'],['肥量','fertilizer','%'],['照度','light','']];
  return panel('各作物的养护条件与生长参数', `<div data-mx="crop">
    ${controls(`<label>作物 <select data-mx-crop>${records.map(row=>`<option data-profile="${escape(JSON.stringify(row))}">${escape(row.name)}</option>`).join('')}</select></label>`)}
    <nav class="farm-jumps" aria-label="当前作物的详细参数"><span>查详细参数</span>
      <a href="#table-生长与资源用量" data-farm-jump="growth">生长耗时</a>
      <a href="#table-环境区间与健康变化" data-farm-jump="environment">适宜环境与伤害</a>
      <a href="#table-结果与产物" data-farm-jump="harvest">产物与耗肥</a></nav>
    <noscript><p class="mx-crop-name">${escape(first.name)}</p></noscript>
    <div class="mx-crop-ranges">${metrics.map(([label,key,unit])=>`<div data-mx-metric="${key}"><span>${label}</span><i aria-hidden="true" style="--start:${first[key][0]}%;--end:${first[key][1]}%"></i><b>${first[key].join('–')}${unit}</b></div>`).join('')}</div>
    <div class="mx-values"><span>满株藤格 <b data-mx-vines>${first.vines}</b></span><span>满株健康 <b data-mx-health>${first.health}</b></span><span>长藤尝试周期 <b data-mx-period>${first.seconds} 秒</b></span></div>
    ${note('区间含两端。按环境持续合格的游戏时间计算，一次长藤尝试可能长出多格，也可能一格都不长。')}
    ${cropScreens(base)}</div>`, 'mx-panel');
}

function farming({crops, values}, base) {
  const original = crops.records.filter(record=>record.old.growable !== false);
  return {
    '新版植物参数': cropProfile(crops, base),
    '旧版的水就是植株生命': table('五种原有作物的水分、肥料与健康', ['项目','旧版','新版'], [['浇水','直接增加植株生命','给箱体补水。实际加进的淡水会稀释盐分'],['施肥','有肥时养护间隔由约 1 秒缩至 0.5 秒','须满足作物的肥量要求，区间内多施不会加快长藤'],['健康上限','每种作物固定','按藤格数增长，未长藤时也有 1 格的上限']]),
    '新版先结算生命再分别处理结果与长藤': table('爆弹石榴一轮养护的健康变化', ['环境（每轮 1 游戏秒）','盐度影响','水、肥、光照','本轮健康变化'], [
      ['无盐，水 8%、肥 5%、照度 2','0','−0.15、−0.10、−0.01','−0.26'],
      ['无盐，水肥光合适','0','恢复 +0.25','+0.25'],
      ['盐度 1.75%，水肥光合适','−0.175','仍有盐，暂停恢复','−0.175'],
    ], '先按盐度调整健康，再扣越界伤害。缺水缺光的活株只要藤格够多，仍会累计结果时间。长藤还要看结果扣肥后，剩余肥量是否合适。'),
    '箱体怎样累计与补跑': table('默认养护间隔下的补算轮数', ['累计游戏时间','本次结算','结算后余量'], [['1.0 秒','0 轮','1.0 秒'],['3.4 秒','3 轮','0.4 秒'],['≥ 50 秒','49 轮','1.0 秒']], '旧版一次最多结算一轮便清空计时。新版保留余量，只要剩余时间严格超过 1 秒，就再结算一轮。最多计入 50 秒，暂停模拟或关闭存档期间不计时。'),
    '长藤速度怎样比较': table('五种原有作物的长藤周期与健康上限', ['作物','旧无肥周期','旧有肥周期','新合格周期','生长系数（旧 → 新）','旧健康上限 → 新满株上限'], original.map(({id,old,new:next})=>[
      cropNames[id],old.approxSecondsPerGrowthAttemptWithoutFertilizer+' 秒',old.approxSecondsPerGrowthAttemptWithContinuousFertilizer+' 秒',next.approxDefaultSecondsPerUninterruptedGrowthAttempt+' 秒',old.growthSpeed+' → '+next.growthSpeed,old.fullyGrownHealth+' → '+next.fullyGrownHealth,
    ]), '周期均为游戏时间。旧值为近似值。新版条件越界就暂停计时，重新达标后接着累积。每次长几格取决于空间和随机分枝。'),
    '生长进度决定何时结果生命影响产物类型': fruitMix(),
    '光源与遮挡': light(),
    '近满水箱里的药用材料': `<p>两格药材一轮耗水 1.8 单位，100 单位满箱一轮后就剩 98.2%。下轮开始前若没补回 99%，药材就会掉健康、暂停长藤。<code>water_%</code> 会取整，显示 99 时实际水位仍可能不够。</p>`,
    '航行时药用产物会留在原地': products(base),
    '药用植物的产出附着与采集': table('药材从主茎到结果', ['植株阶段','每次抽取生成产物的概率','产物位置'], [
      ['仅主茎（1 格）','0%，已开始计时','没有可用分枝'],
      ['水生酵母菌、史莱姆变形细菌（2 / 3 格）','约 0.133%','非主茎藤格'],
      ['五种药材各自长满（2 / 2 或 3 / 3 格）','0.2%','随机选一个非主茎藤格'],
    ], '只计本轮养护后仍存活的植株，每满 11 个合格轮次抽一次，每次成功生成一件。'),
    '种植箱与自动照料': `<p>断电只停监测。植株仍能长藤、结果，船员和机器人也能照料。如果生长灯一并熄灭，需要光照的作物仍会受影响。</p>` + gardeningRecipes(values),
    '浇水施肥和盐度': table('箱体的淡水、海水与肥料', ['来源','每游戏秒增加','附带效果'], [['喷壶 · 淡水','10 单位水','按实际加水量稀释盐分'],['箱体浸水 · 海水','33 单位水','盐度增加 0.025 个百分点，上限 3.5%'],['使用肥料','10 单位肥','肥料耐久减少 10']], '50 单位水、盐度 1.75% 的箱子，加进 10 单位淡水后盐度约为 1.46%。满箱无法再加水，继续喷洒也不会稀释盐分。'),
    '检查清空与机器人照料': table('园艺命令的补水门槛', ['作物','适宜水位','开始补水','完成补水'], [['烟草藤','40–60%','低于 50%','高于 55%'],['五种药用作物','99–100%','低于 99.5%','高于 99.75%']], '开始线取适宜区间的中点，完成线取从下限到上限的 75% 处。喷壶分步加水，最后一次喷洒可能使实际水位略高于完成线。'),
    '同时有过湿和盐度时的恢复判断': `<p>以爆弹石榴为例，健康上限 210、盐度 2%、水位高出上限 5 个百分点时，过湿预计损失 20.7 点，盐害另损失约 40 点。当前只有 55 点健康，估算撑不到恢复。按原版单槽箱、肥量和光照合适、水位降至下限再补水计算。若补入淡水稀释了盐分，实际盐害可能更低。</p>`,
  };
}

export function mechanicsVisuals(key, model, base = '../') {
  if (key === 'circuits') return circuits();
  if (key === 'power') return power();
  if (key === 'farming') return farming(model, base);
  return {};
}
