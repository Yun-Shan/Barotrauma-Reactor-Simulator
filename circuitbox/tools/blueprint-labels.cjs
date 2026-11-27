'use strict';

// Player-facing wording shared by the library organizer and its rebuilds.
function notes(meta) {
  const f = meta.relative;
  if (f.endsWith('.xml')) return { title: '新型温控反应堆存档', body: '对应的电路盒导入文件为同目录的“[WIP]新型温控反应堆2.txt”。', extra: '温控与反馈分组按当前负载调节裂变率和涡轮输出。' };
  if (meta.template === 'action') return {
    title: meta.title,
    body: '按端口名称接入反应堆，输出 1 接 set_fissionrate，输出 2 接 set_turbineoutput。\n额定功率 5000 kW。',
  };
  if (meta.template === 'load') return {
    title: meta.title,
    body: meta.wave + '\n输出 0 接引擎的 set_force 或水泵的 set_speed。\n按可调设备的满负载功率换算百分比。',
    extra: meta.index === 7 ? '暂停后导入，让相位与正弦振荡器同时启动。' : ''
  };
  if (meta.manualPlant) return {
    title: '植物浇水计时器 · 手动通用版',
    body: '水传感器与最低的花盆等高，默认 0/1 信号接输入 1。浇水后按输入 7 的按钮。输出 1 接植物名显示器，输出 2 接剩余秒数显示器。\n耳机接收同频道的浇水提示。',
    extra: meta.timingSafe || meta.manualPlantFormat === 'static-table' ? '复制下方对应植物的整行参数，粘贴到“植物参数与提示查表”中串联组件的分隔符（Separator）。确认后按输入 7 的重置按钮。' :
      '将对应植物的一整行参数复制到“植物参数”内存的Value，确认后按重置按钮开始计时。\n参数依次为植物名、正常消耗率、泡水消耗率。满寿命与重置值为19500。',
    parameterComponent: meta.timingSafeParameter ?? (meta.manualPlantFormat === 'static-table' ? 2 : 14),
    cards: meta.plants.map(p => ({ header: p.name + '参数', body: p.value })),
    extraCards: meta.manualPlantFormat === 'static-table' && !meta.timingSafe ? [{ header: '查表串联手工接线', body: '先放“植物参数与提示查表”的串联，再放“每秒扣水与浇水重置”的内存，最后放除法。内存与除法都接串联的 signal_in1，内存另接 signal_in2。' }] : []
  };
  if (/植物浇水/.test(f)) return {
    title: /石榴/.test(f) ? '爆弹石榴浇水计时器' : '植物浇水计时器',
    body: '水传感器与最低的花盆等高，默认 0/1 信号接输入 1。浇水后按输入 7 的重置按钮。' +
      (/石榴/.test(f) ? '' : '输入 8 接选种按钮。') + '\n输出 2 接剩余秒数显示器，耳机接收同频道的浇水提示。',
    extra: meta.timingSafe ? '重置恢复满寿命 19500，倒计时随泡水状态变化。' : ''
  };
  if (/燃料剩余时间/.test(f)) return {
    title: '反应堆燃料剩余时间',
    body: '输入1接反应堆燃料百分比。电路自动统计燃料变化间隔，结果显示为分钟:秒。\n' + (meta.externalDisplay ? '输出1接文字显示器的signal_in，积累有效样本后开始显示。' : '在“剩余时间”内存查看结果，积累有效样本后开始显示。'),
    extra: meta.notification ? '已有有效采样后，暂停更新。“累计时间与样本数”中上方内存是样本数，下方内存填目标内部均值 × 样本数。提交后恢复。' : ''
  };
  if (/燃料提示/.test(f)) return {
    title: '反应堆燃料提示',
    body: '输入 1 接反应堆 fuel_percentage_left（0～400 的整数），输入 2 接燃料热值。燃料稳定后提示余量，另有补充燃料与燃料棒数量提示。\n耳机与 Wi-Fi 使用同一频道。',
    extra: ''
  };
  if (/自动气闸控制器/.test(f)) return {
    title: '自动气闸控制器',
    body: '输入1接舱内位移传感器，2接舱外传感器，3接对接舱口状态。输入7、8分别接舱外、舱内按钮。输出1接手动舱口的设置状态。',
    extra: meta.repaired ? '输入4接导航的切换对接，输出2接对接舱口的切换状态。对接、传感器和手动按钮共同控制气闸。' : '传感器负责自动开关门，内外按钮可取得手动开门控制。'
  };
  if (/聊天栏输出器/.test(f)) return {
    title: '聊天提示队列', body: '把同频道发来的消息排队，按振荡器间隔依次发送到聊天栏。\n接收与发送使用图中的Wi-Fi频道。',
    extra: '内存保存队列文本。Delay=0.04时可暂存同时到达的4个信号；调节振荡器频率可改变出队间隔。'
  };
  if (meta.upstream) {
    const n = {
      'ballast_flora_colored': ['压载舱植物处理', '开关0排水，开关1恢复正常控制。红、黄、绿灯分别表示开关状态、水中状态及排干状态。', '绿灯后可开始处理压载舱植物。'],
      'default_docking_hatch': ['标准对接舱口', '输入1接导航切换对接，2接舱门状态，3接对接舱口状态，4、5接对接与分离事件。输出1、2分别控制对接舱口和舱门。', '舱门与对接舱口的状态输入接各自的 state_out。'],
      'guard_drowner': ['对接气闸与外海门控制', '输入1接导航切换，2接舱门状态，3接对接舱口状态，4、5接对接与分离事件，6接模式开关，7接外海门状态。', '模式开关启用后，关闭内侧通道并开启外海门。状态输入使用默认0/1信号。'],
      'self_closing_airlock': ['自动关门气闸', '对接后开门，航行中按设定延迟关闭，分离事件触发关门。输入1接导航切换，2、3接舱门及对接口状态，5接分离事件。', '输出1接对接舱口切换，输出2接舱门切换。状态传感器每帧输出默认0/1信号。'],
      'countdown_timer': ['倒计时', '输入1接按钮，输出1接文字显示器。每秒递减一次，按钮可重置倒计时。', '起始值在检查器Output中填写：目标秒数加1。'],
      'on_the_blink': ['低耐久闪灯', '将各设备的 condition_out 接到对应输入，把同编号输出接到提示灯 set_state。设备耐久低于 20% 时闪灯。', '振荡器频率控制闪灯节奏。'],
      'basic_reactor': ['基础省油反应堆', '输入1接负载，2接燃料热值。输出1接设置裂变率，2接设置涡轮输出。', '功率标定内存填反应堆额定功率÷100，裂变常量为75。'],
      'overclock_reactor': ['超频反应堆', '输入1接负载，2接燃料热值，3接实际功率，4接温度。输出1接设置裂变率，2接设置涡轮输出。', '倍率k表示目标电压比例。' + (meta.simplified ? '本版常量填写2k，例如2.3对应1.15倍。' : '当前倍率为1.15。')],
      'overclock_auto_reactor': ['航行自适应超频反应堆', '输入1接负载，2接燃料热值，3接实际功率，4接温度，5接引擎速度信号。输出1、2分别设置裂变率与涡轮输出。', meta.fixedSpeedThreshold
        ? '速度绝对值大于比较器的第二固定值 10 时使用航行倍率。真输出与假输出填写目标倍率的两倍。'
        : meta.decimal ? '输入5使用−100～100的标准数值信号，启动值为0。正则选择航行与停船倍率，Output与FalseOutput填写2k。' : '数值比较器按速度选择航行与停船倍率。' + (meta.simplified ? '两个输出值填写2k。' : '两个输出值填写目标电压比例k。')],
      'auto_discharge_new_style': ['自动放电线圈', '人员与怪物传感器共同控制放电。输入1接怪物传感器，2接人员传感器，输出1接放电线圈触发。', '振荡器频率控制放电间隔，0.25Hz对应4秒。']
    }[meta.upstream];
    return { title: n[0], body: n[1], extra: n[2] };
  }
  if (/袋鼠/.test(f)) return { title: '袋鼠号电网控制器', body: '按低压电网负载、主网电压及分配器功率计算分配比例，并根据超压状态控制电池。', extra: '分配器按5%档位输出，目标电压由对应常量设置。' };
  if (/低压电网/.test(f)) return { title: '低压电网控制器', body: '根据电压偏差自动调节电池充电速率，使低压电网维持在目标电压附近。', extra: '目标常用值为0.51，充电速率下限由积分器设置。' };
  if (/adder|两路加法/.test(f)) return { title: '两路数值相加', body: '输入1、2接两路数值，输出为两数之和。' + (meta.timingSafe ? '将成对更新的两路信号接入输入端。' : ''), extra: '可在加法器中设置结果上下限。' };
  const reactor = /反应堆/.test(f);
  return { title: f.split('/').at(-1).replace(/\.(?:txt|xml)$/, '').replace(/\[WIP\]|\(WIP\)/g, '').trim(),
    body: reactor ? '接入反应堆的负载、温度、燃料热值及功率信号，输出连接裂变率和涡轮设置。端口名称标明各路用途。' : '按端口名称接入对应的传感器与执行设备。',
    extra: '' };
}

const reactorPorts = {
  input: { 1: '当前负载（kW）', 2: '燃料热值', 3: '实际功率（kW）', 4: '反应堆温度', 5: '航行速度信号' },
  output: { 1: '设置裂变率', 2: '设置涡轮输出' },
};
const dockingPorts = {
  input: { 1: '导航切换对接', 2: '舱门状态', 3: '对接舱口状态', 4: '对接事件', 5: '分离事件', 6: '排水模式开关', 7: '外海门状态' },
  output: { 1: '切换对接舱口', 2: '切换舱门', 3: '设置内侧门状态', 4: '设置外海门状态' },
};
const plantPorts = {
  input: { 1: '泡水状态（0/1）', 7: '浇水后重置', 8: '选择植物' },
  output: { 1: '植物名称', 2: '剩余存活秒数' },
};
const upstreamPorts = {
  default_docking_hatch: dockingPorts,
  guard_drowner: dockingPorts,
  self_closing_airlock: dockingPorts,
  overclock_reactor: reactorPorts,
  overclock_auto_reactor: reactorPorts,
  ballast_flora_colored: { input: { 1: '排水开关', 2: '导航纵向速度', 3: '水传感器' }, output: { 1: '指示灯开关及颜色', 2: '水泵目标水位', 3: '水泵开关' } },
  countdown_timer: { input: { 1: '重置按钮' }, output: { 1: '剩余秒数显示' } },
  auto_discharge_new_style: { input: { 1: '怪物传感器', 2: '人员传感器' }, output: { 1: '触发放电线圈' } },
};

function labelPorts(blueprint, meta) {
  const rails = meta.template === 'action' ? reactorPorts :
    meta.template === 'load' ? { input: {}, output: { 0: '负载百分比' } } :
      /植物浇水/.test(meta.relative) ? plantPorts : upstreamPorts[meta.upstream];
  if (!rails) return;
  for (const [key, prefix, endpoint] of [['input', 'signal_in', 'from'], ['output', 'signal_out', 'to']]) {
    const active = new Set(blueprint.wires.filter(w => w[endpoint].target === null).map(w => w[endpoint].name));
    blueprint[key + 'Node'].labels = Object.fromEntries(Object.entries(rails[key])
      .map(([index, label]) => [prefix + index, label]).filter(([name]) => active.has(name)));
  }
}

module.exports = { notes, labelPorts };
