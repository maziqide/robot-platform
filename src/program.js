import { getModel } from './catalog.js';
import { planMotion, validJoints } from './kinematics.js';

export const PROGRAM_VERSION = 1;
export const MAX_STEPS = 10000;

// Serializable instruction tree. Expressions are evaluated at execution time,
// so changing a simulated DI while waiting still affects the following branch.
export function validateProgram(program, model = getModel()) {
  if (program?.version !== PROGRAM_VERSION || program.modelId !== model.id || program.geometry !== model.revision || program.jointUnit !== 'deg') throw new Error('程序版本、型号或单位不匹配');
  let count = 0;
  const fail = (node, message) => { throw Object.assign(new Error(message), {blockId: node?.blockId}); };
  function nodeLimit(node, depth) {
    if (!node || depth > 60 || ++count > 500) fail(node, '程序过大或嵌套过深');
  }
  function expression(e, depth) {
    nodeLimit(e, depth);
    if (e.kind === 'boolean' && typeof e.value === 'boolean') return;
    if (e.kind === 'di' && Number.isInteger(e.channel) && e.channel >= 0 && e.channel < 8) return;
    if (e.kind === 'not') return expression(e.value, depth + 1);
    if (['and', 'or'].includes(e.kind)) { expression(e.left, depth + 1); expression(e.right, depth + 1); return; }
    fail(e, '逻辑表达式无效');
  }
  function body(nodes, depth = 0) {
    if (!Array.isArray(nodes)) fail(null, '指令列表无效');
    for (const n of nodes) {
      nodeLimit(n, depth);
      if (['movej', 'movel'].includes(n.kind)) { if (!validJoints(n.q, model)) fail(n, '目标关节超出当前型号限位'); }
      else if (n.kind === 'wait') { if (!Number.isFinite(n.seconds) || n.seconds < 0 || n.seconds > 60) fail(n, '等待时间应为 0–60 秒'); }
      else if (n.kind === 'setdo') { if (!Number.isInteger(n.channel) || n.channel < 0 || n.channel > 7 || typeof n.value !== 'boolean') fail(n, '输出通道或值无效'); }
      else if (n.kind === 'repeat') { if (!Number.isInteger(n.count) || n.count < 1 || n.count > 1000) fail(n, '循环次数无效'); body(n.body, depth + 1); }
      else if (n.kind === 'if') {
        if (!Array.isArray(n.branches) || !n.branches.length || n.branches.length > 500) fail(n, '条件分支无效');
        for (const branch of n.branches) { expression(branch.condition, depth + 1); body(branch.body, depth + 1); }
        body(n.otherwise, depth + 1);
      } else fail(n, '不支持的程序指令');
    }
  }
  body(program.body);
  return program;
}

export function executeProgram(program, readInputs = () => Array(8).fill(false), model = getModel()) {
  const frozen = structuredClone(validateProgram(program, model));
  let steps = 0;
  function evaluate(e) {
    if (e.kind === 'boolean') return e.value;
    if (e.kind === 'di') return readInputs()[e.channel] === true;
    if (e.kind === 'not') return !evaluate(e.value);
    if (e.kind === 'and') return evaluate(e.left) && evaluate(e.right);
    return evaluate(e.left) || evaluate(e.right);
  }
  function* chain(nodes) {
    for (const n of nodes) {
      const emit = command => {
        if (++steps > MAX_STEPS) throw Object.assign(new Error('程序超过 10000 步，已停止'), {blockId: n.blockId, code: 'STEP_LIMIT'});
        return command;
      };
      if (n.kind === 'repeat') {
        for (let i = 0; i < n.count; i++) { yield emit({kind: 'trace', blockId: n.blockId}); yield* chain(n.body); }
      } else if (n.kind === 'if') {
        yield emit({kind: 'trace', blockId: n.blockId});
        const branch = n.branches.find(b => evaluate(b.condition));
        yield* chain(branch ? branch.body : n.otherwise);
      } else yield emit(n);
    }
  }
  return chain(frozen.body);
}

export function preflightProgram(program, {q, speed, inputs}, model = getModel()) {
  const report = {ok: false, steps: 0, motions: 0, duration: 0, inputs: [...inputs], errors: [], warnings: ['按当前 DI 快照检查所选分支；运行时 DI 变化可能选择其他路径。', '只检查离线运动学，不包含碰撞、动力学或真机节拍验证。']};
  let current = [...q], command;
  try {
    for (command of executeProgram(program, () => report.inputs, model)) {
      report.steps++;
      if (['movej', 'movel'].includes(command.kind)) {
        const motion = planMotion(current, command.q, command.kind, speed, model);
        current = motion.path.at(-1); report.duration += motion.duration; report.motions++;
      } else if (command.kind === 'wait') report.duration += command.seconds;
    }
    report.ok = true;
  } catch (e) {
    report.errors.push({code: e.code || 'PROGRAM_INVALID', blockId: e.blockId || command?.blockId, step: report.steps, message: e.message, sample: e.sample});
  }
  return report;
}
