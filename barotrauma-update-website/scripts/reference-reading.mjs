import { afflictionLabel } from './afflictions.mjs';
import { docsArchive } from './catalog.mjs';
import { localizedText, topicUrl } from './render.mjs';
import { referenceTable } from './reference-table.mjs';

// These passages accompany charts or preserve a short lookup in place of a
// longer source passage. A named detail keeps secondary rules and measurements.
export function referenceReading(topic, heading, base) {
  const name = localizedText(heading);
  if (topic === 'equipment' && name === '大型容器在船内改分类') return {
    body: `<p>分类随柜子保存，船员整理物品和进站补给时据此选柜。联机时服务器复查交互、队伍、权限和所选类别。修改被拒绝后，柜子恢复为服务端的分类。</p>
      <details class="reading-notes"><summary>柜体模板与固定标签</summary><p><code>ShowContainerType</code> 可覆盖默认格数门槛。<code>SelectableInGameFor</code> 指定可选船种，<code>ShowInContainerUI</code> 控制面板显示。清空时仍保留模板自带的标签和本船种不可选的原标签。</p></details>`,
  };
  if (topic === 'combat') {
    switch (name) {
      case '怪物行为与破壁伤害': return {
        body: '<p>普通锤头煞的破壁伤害更集中在撞击点，主冷却从 7 秒延长到 10 秒。它会躲避枪火，破壁后也会后撤。虎尾煞咬住目标 2 秒后转入后撤，幼生摩螺克恢复了挂在艇壳上的能力。</p>',
        detail: '攻击距离、其他生物改动与 EMP 门槛',
      };
      case '武器、爆炸与伤害归属': return {
        body: '<p>酸液手榴弹和燃素手榴弹的后续伤害归原投掷者，从导航终端发射的深水炸弹归按键者。爆炸天赋的增伤现在也会随距离和遮挡衰减，抗性天赋按乘积合并。</p>',
        detail: '弹丸判定、工具命中与天赋修复',
      };
      case '原生肢体与普通义肢': return {
        body: referenceTable('人类前臂、手、小腿和足的断肢门槛', ['版本与条件', '正伤害门槛'], [
          ['旧版骨架，未按生命力分档', 1],
          ['新版，角色生命力 ≥ 0', 30],
          ['新版，角色生命力 < 0', 10],
        ]) + '<p>本次更新加入活体断肢。原生部位和装在同侧的义肢共用门槛。达到门槛后仍要检查关节是否允许断开，以及这次攻击的断肢概率。义肢接回的关节再次断开时，义肢会掉落。</p>',
        detail: '可用手数、钩子持握与瞄准摇晃、义肢护甲与生命力换算',
      };
      case '特殊义肢的专属效果': return {
        body: '<p>自行车喇叭臂由小丑圣母之子出售。内置的小丑喇叭固定占用同侧手持槽，该手仍计入可用手数。喇叭每 2 秒可用一次，音效和 AI 声响范围都是 1,000 游戏单位。</p>',
      };
      case '用药、状态和烟具': return {
        body: `<p>机器人用广谱抗生素治疗${afflictionLabel('huskinfection', base)}的适用度条目已移除。医务兵判断是否达到 75% 治疗门槛时，也会计入受伤部位对生命力的影响。</p>`,
        detail: '用药判定、医疗界面、状态改名与烟具配方',
      };
      case '潜水装备、堆叠与制作': return {
        body: '<p>潜水服配方里的钛铝合金换成钢筋，解构时改返铁。一次性潜水服落地且耐久低于 50% 时，每秒损耗 0.1 点，到零消失。</p>',
        detail: '重生配装、制作取消与旧存档配方',
      };
      case '宠物、掉落与船员收纳': return {
        body: referenceTable('死亡库存与尸体解构产物', ['生物', '取得方式', '产物变化'], [
          ['摩螺克、黑色摩螺克', '死亡库存', '各新增一种含 1 份摩螺克奶的库存组合'],
          ['花生', '解构尸体', '1 份碳换为 1 份异星肉'],
          ['虎尾煞', '解构尸体', '3 份碳换为 3 份异星肉，另有 50% 概率得到 1 份虎尾煞胸肉排'],
        ]) + '<p>宠物食物基价从 120 降到 20 马克。花生现在只有进入角色视线才会僵住。</p>',
        detail: '解构耗时、回合末遗物及船员补给',
      };
    }
  }
  if (topic === 'sites') {
    switch (name) {
      case '怎么用这张表': return {
        body: `<ol><li>先关逐艇表指定的隔离门，再开外门或切墙。以开口中心为原点摆箱，表中坐标指箱心。箱宽 64 个游戏单位。</li>
          <li>保持开口，在能看见箱子的站位把药材拖到箱上，每箱一株。舱外照度为 0，浸水会补水。<a href="${topicUrl('farming', base)}#水肥区间与光照阈值">五种药材的肥量范围</a></li>
          <li>人从原艇侧探出，让手里的肥料仍归原艇。喷口高于箱顶、横向在箱宽内，到箱心无遮挡时，按住右键和左键补肥。补完可关门或焊墙，下次再开同一处。</li></ol>`,
      };
      case '舱室边界、船壳与操作站位': return {
        body: '<p>固定的箱子可被船壳贴图遮住。17 艘艇已核验的 836 个箱位都在舱室外，其中 11 艘有箱缘贴着舱室边界。封墙后能否采收，还要看角色能否到达产物。</p>',
        detail: '逐艇墙体余量、人物站位与碰撞核验',
      };
      case '封墙后的采收': return {
        body: '', detail: '两艇的采收坐标、游动姿态与组件验证',
      };
    }
  }
  if (topic === 'sources') {
    if (name === '机器数据') {
      const downloads = [['index', '数据总索引'], ['gameplay-values', '玩法数值'], ['resources', '资源差异'], ['changelog', '逐条日志'], ['code-files', '源码变更']];
      return {
        body: `<div class="reference-links">${downloads.map(([file, label]) => `<a href="${docsArchive}/data/${file}.json">${label}</a>`).join('')}</div>`,
        detail: 'JSON 字段、缺省值与船体行号',
      };
    }
    if (name === '版本与证据') return {
      body: '<p>两份日志的标题都是 v1.15.30.0，本站采用本机程序版本 1.15.33.2。Steam 公告有 222 条，公开日志和本机日志多一条 NPC 工作站权限改动，共 223 条。</p><p>原版资源逐文件比对 SHA-256，再核对 XML 字段与解压后的船体。程序改动对照发布提交及其父提交。游戏专名按两版简中资源核对，改名写作“旧译(新译)”。</p>',
    };
  }
}
