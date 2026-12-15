/**
 * Zero-dependency, stateful multi-language syntax highlighter and XSS-safe Markdown renderer.
 *
 * Tracks multi-line block comments (/* ... *\/, <!-- ... -->, --[[ ... ]], <# ... #>,
 * {- ... -}, =begin ... =end) and multi-line Python/Julia docstrings ("""...""", '''...''')
 * across lines so comments and docstrings always render authentically in comment style,
 * while never mis-highlighting comment tokens inside quoted strings.
 */

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface LangSpec {
  id: string;
  label: string;
  lineComments: string[];
  blockComments?: Array<[string, string]>;
  /** Triple-quoted multi-line strings treated as docstrings/comments (e.g. Python). */
  tripleDocQuotes?: boolean;
  /** Backtick template strings (JS/TS/Go). */
  backtickStrings?: boolean;
  /** Single-quoted strings allowed. */
  singleQuotes?: boolean;
  /** Case-insensitive keywords (SQL, VHDL, Batch). */
  caseInsensitiveKw?: boolean;
  /** Start-of-line `*` comments (SPICE). */
  starLineStartComment?: boolean;
  keywords?: Set<string>;
  specialMode?: 'json' | 'yaml' | 'html' | 'md' | 'diff' | 'plain';
}

const KW_JS = new Set([
  'import', 'export', 'from', 'default', 'const', 'let', 'var', 'function', 'return', 'if', 'else',
  'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw',
  'async', 'await', 'class', 'extends', 'implements', 'interface', 'type', 'enum', 'new', 'this',
  'super', 'typeof', 'instanceof', 'in', 'of', 'as', 'readonly', 'private', 'public', 'protected',
  'static', 'declare', 'namespace', 'abstract', 'override', 'yield', 'delete', 'void',
  'true', 'false', 'null', 'undefined', 'NaN', 'Infinity',
]);

const KW_PY = new Set([
  'import', 'from', 'as', 'def', 'class', 'return', 'yield', 'if', 'elif', 'else', 'for', 'while',
  'break', 'continue', 'pass', 'try', 'except', 'finally', 'raise', 'with', 'lambda', 'async',
  'await', 'and', 'or', 'not', 'in', 'is', 'True', 'False', 'None', 'global', 'nonlocal', 'assert',
  'del', 'match', 'case', 'type',
]);

const KW_C = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue', 'return',
  'goto', 'struct', 'enum', 'union', 'typedef', 'sizeof', 'const', 'static', 'extern', 'inline',
  'volatile', 'register', 'restrict', 'void', 'int', 'long', 'short', 'char', 'float', 'double',
  'bool', 'unsigned', 'signed', 'auto', 'class', 'public', 'private', 'protected', 'template',
  'typename', 'namespace', 'using', 'virtual', 'override', 'final', 'constexpr', 'noexcept',
  'new', 'delete', 'this', 'try', 'catch', 'throw', 'operator', 'friend', 'explicit', 'mutable',
  'true', 'false', 'nullptr', 'NULL', 'size_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t',
  'int8_t', 'int16_t', 'int32_t', 'int64_t',
]);

const KW_RUST = new Set([
  'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else', 'enum', 'extern',
  'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod', 'move', 'mut', 'pub',
  'ref', 'return', 'self', 'Self', 'static', 'struct', 'super', 'trait', 'true', 'type', 'unsafe',
  'use', 'where', 'while', 'bool', 'char', 'str', 'i8', 'i16', 'i32', 'i64', 'i128', 'isize',
  'u8', 'u16', 'u32', 'u64', 'u128', 'usize', 'f32', 'f64', 'Some', 'None', 'Ok', 'Err',
]);

const KW_GO = new Set([
  'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough', 'for',
  'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'package', 'range', 'return', 'select',
  'struct', 'switch', 'type', 'var', 'true', 'false', 'nil', 'iota', 'string', 'int', 'int64',
  'uint', 'uint64', 'float64', 'bool', 'byte', 'rune', 'error', 'any',
]);

const KW_JVM = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const',
  'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float',
  'for', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native', 'new',
  'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'super', 'switch',
  'synchronized', 'this', 'throw', 'throws', 'try', 'void', 'volatile', 'while', 'record', 'sealed',
  'var', 'val', 'fun', 'object', 'override', 'companion', 'data', 'when', 'is', 'in', 'as', 'def',
  'trait', 'match', 'yield', 'using', 'namespace', 'async', 'await', 'struct', 'func', 'let',
  'guard', 'protocol', 'extension', 'true', 'false', 'null', 'nil',
]);

const KW_HDL = new Set([
  'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic', 'bit', 'byte', 'int',
  'integer', 'real', 'time', 'parameter', 'localparam', 'assign', 'always', 'always_ff',
  'always_comb', 'always_latch', 'begin', 'end', 'if', 'else', 'case', 'casex', 'casez', 'endcase',
  'default', 'for', 'while', 'repeat', 'forever', 'generate', 'endgenerate', 'genvar', 'posedge',
  'negedge', 'edge', 'function', 'endfunction', 'task', 'endtask', 'typedef', 'struct', 'enum',
  'union', 'packed', 'interface', 'endinterface', 'modport', 'package', 'endpackage', 'import',
  'export', 'initial', 'return', 'signed', 'unsigned', 'automatic', 'static', 'local', 'protected',
  'class', 'endclass', 'extends', 'virtual', 'property', 'endproperty', 'assert', 'assume', 'cover',
]);

const KW_VHDL = new Set([
  'library', 'use', 'entity', 'is', 'port', 'generic', 'in', 'out', 'inout', 'buffer', 'end',
  'architecture', 'of', 'begin', 'signal', 'variable', 'constant', 'type', 'subtype', 'process',
  'if', 'then', 'elsif', 'else', 'case', 'when', 'others', 'for', 'loop', 'while', 'generate',
  'component', 'map', 'downto', 'to', 'and', 'or', 'not', 'xor', 'nand', 'nor', 'return', 'function',
  'procedure', 'package', 'body', 'std_logic', 'std_logic_vector', 'unsigned', 'signed', 'integer',
]);

const KW_SH = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'for', 'in', 'do', 'done', 'while', 'until', 'case', 'esac',
  'function', 'return', 'local', 'export', 'readonly', 'declare', 'set', 'unset', 'shift', 'exec',
  'exit', 'trap', 'source', 'true', 'false', 'echo', 'printf', 'cd', 'pwd', 'test',
  'proc', 'foreach', 'puts', 'expr', 'global', 'upvar', 'uplevel', 'switch', 'catch', 'namespace',
  'FROM', 'RUN', 'CMD', 'LABEL', 'EXPOSE', 'ENV', 'ADD', 'COPY', 'ENTRYPOINT', 'VOLUME', 'WORKDIR', 'ARG',
  'cmake_minimum_required', 'project', 'add_executable', 'add_library', 'target_link_libraries', 'find_package', 'endif', 'endforeach',
]);

const KW_SQL = new Set([
  'select', 'from', 'where', 'join', 'inner', 'left', 'right', 'outer', 'full', 'cross', 'on',
  'group', 'by', 'order', 'asc', 'desc', 'having', 'limit', 'offset', 'insert', 'into', 'values',
  'update', 'set', 'delete', 'create', 'alter', 'drop', 'table', 'index', 'view', 'trigger',
  'database', 'schema', 'primary', 'key', 'foreign', 'references', 'unique', 'not', 'null',
  'default', 'and', 'or', 'in', 'is', 'like', 'between', 'exists', 'case', 'when', 'then', 'else',
  'end', 'as', 'distinct', 'union', 'all', 'with', 'recursive', 'returning', 'begin', 'commit',
  'rollback', 'transaction', 'true', 'false', 'integer', 'text', 'varchar', 'boolean', 'timestamp',
]);

const KW_LUA = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function', 'goto', 'if', 'in',
  'local', 'nil', 'not', 'or', 'repeat', 'return', 'then', 'true', 'until', 'while',
]);

const KW_RUBY = new Set([
  'alias', 'and', 'begin', 'break', 'case', 'class', 'def', 'defined?', 'do', 'else', 'elsif',
  'end', 'ensure', 'false', 'for', 'if', 'in', 'module', 'next', 'nil', 'not', 'or', 'redo',
  'rescue', 'retry', 'return', 'self', 'super', 'then', 'true', 'undef', 'unless', 'until', 'when',
  'while', 'yield', 'require', 'require_relative', 'include', 'extend', 'attr_reader', 'attr_accessor',
]);

const KW_PHP = new Set([
  'abstract', 'and', 'array', 'as', 'break', 'callable', 'case', 'catch', 'class', 'clone', 'const',
  'continue', 'declare', 'default', 'do', 'echo', 'else', 'elseif', 'empty', 'enum', 'extends',
  'final', 'finally', 'fn', 'for', 'foreach', 'function', 'global', 'if', 'implements', 'include',
  'instanceof', 'interface', 'isset', 'match', 'namespace', 'new', 'or', 'private', 'protected',
  'public', 'readonly', 'require', 'require_once', 'return', 'static', 'switch', 'throw', 'trait',
  'try', 'unset', 'use', 'var', 'while', 'yield', 'true', 'false', 'null',
]);

const KW_HASKELL = new Set([
  'case', 'class', 'data', 'default', 'deriving', 'do', 'else', 'forall', 'foreign', 'if', 'import',
  'in', 'infix', 'infixl', 'infixr', 'instance', 'let', 'module', 'newtype', 'of', 'qualified',
  'then', 'type', 'where', 'True', 'False', 'Just', 'Nothing',
]);

const KW_ELIXIR = new Set([
  'def', 'defp', 'defmodule', 'defstruct', 'defprotocol', 'defimpl', 'defmacro', 'do', 'end', 'fn',
  'if', 'unless', 'else', 'case', 'cond', 'with', 'for', 'try', 'rescue', 'catch', 'after', 'raise',
  'import', 'alias', 'require', 'use', 'when', 'and', 'or', 'not', 'in', 'true', 'false', 'nil',
]);

const KW_JULIA = new Set([
  'function', 'end', 'struct', 'mutable', 'abstract', 'primitive', 'type', 'module', 'baremodule',
  'using', 'import', 'export', 'if', 'elseif', 'else', 'for', 'while', 'break', 'continue', 'try',
  'catch', 'finally', 'return', 'let', 'local', 'global', 'const', 'do', 'begin', 'quote', 'macro',
  'where', 'in', 'isa', 'true', 'false', 'nothing',
]);

const KW_R = new Set([
  'if', 'else', 'repeat', 'while', 'function', 'for', 'in', 'next', 'break', 'TRUE', 'FALSE',
  'NULL', 'Inf', 'NaN', 'NA', 'library', 'require', 'return',
]);

const KW_PROTO = new Set([
  'syntax', 'edition', 'package', 'import', 'public', 'weak', 'option', 'message', 'enum', 'service',
  'rpc', 'returns', 'stream', 'oneof', 'map', 'reserved', 'extensions', 'extend', 'repeated',
  'optional', 'required', 'bool', 'string', 'bytes', 'int32', 'int64', 'uint32', 'uint64', 'sint32',
  'sint64', 'fixed32', 'fixed64', 'float', 'double', 'true', 'false',
]);

const KW_CSS = new Set([
  'important', 'from', 'to', 'and', 'or', 'not', 'only', 'screen', 'print', 'all', 'none', 'auto',
  'inherit', 'initial', 'unset', 'flex', 'grid', 'block', 'inline', 'relative', 'absolute', 'fixed',
  'sticky', 'transparent', 'currentColor', 'solid', 'dashed', 'dotted',
]);

const KW_MATLAB = new Set([
  'function', 'end', 'if', 'elseif', 'else', 'for', 'parfor', 'while', 'switch', 'case', 'otherwise',
  'try', 'catch', 'break', 'continue', 'return', 'global', 'persistent', 'classdef', 'properties',
  'methods', 'events', 'true', 'false',
]);

const KW_NIX = new Set([
  'let', 'in', 'with', 'rec', 'inherit', 'if', 'then', 'else', 'assert', 'or', 'true', 'false', 'null',
]);

const KW_PS = new Set([
  'function', 'param', 'begin', 'process', 'end', 'if', 'elseif', 'else', 'switch', 'for', 'foreach',
  'while', 'do', 'until', 'break', 'continue', 'return', 'try', 'catch', 'finally', 'throw', 'class',
  'enum', 'using', 'filter', 'in', 'true', 'false', 'null',
]);

export function detectLangSpec(ext: string, name = ''): LangSpec {
  const lower = name.toLowerCase();
  if (lower === 'makefile' || lower === 'gnumakefile' || ext === '.mk') {
    return { id: 'makefile', label: 'Makefile', lineComments: ['#'], singleQuotes: true, keywords: KW_SH };
  }
  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) {
    return { id: 'dockerfile', label: 'Dockerfile', lineComments: ['#'], singleQuotes: true, keywords: KW_SH };
  }
  if (lower === 'cmakelists.txt' || ext === '.cmake') {
    return { id: 'cmake', label: 'CMake', lineComments: ['#'], blockComments: [['#[[', ']]']], keywords: KW_SH };
  }
  if (lower === '.gitignore' || lower === '.gitattributes' || lower === '.dockerignore' || lower === '.npmignore') {
    return { id: 'ignore', label: 'Ignore', lineComments: ['#'] };
  }
  if (lower === '.env' || lower.startsWith('.env.')) {
    return { id: 'dotenv', label: 'Env', lineComments: ['#'], singleQuotes: true };
  }

  switch (ext) {
    case '.ts':
    case '.mts':
    case '.cts':
      return { id: 'ts', label: 'TypeScript', lineComments: ['//'], blockComments: [['/*', '*/']], backtickStrings: true, singleQuotes: true, keywords: KW_JS };
    case '.tsx':
      return { id: 'tsx', label: 'TSX', lineComments: ['//'], blockComments: [['/*', '*/']], backtickStrings: true, singleQuotes: true, keywords: KW_JS };
    case '.js':
    case '.mjs':
    case '.cjs':
      return { id: 'js', label: 'JavaScript', lineComments: ['//'], blockComments: [['/*', '*/']], backtickStrings: true, singleQuotes: true, keywords: KW_JS };
    case '.jsx':
      return { id: 'jsx', label: 'JSX', lineComments: ['//'], blockComments: [['/*', '*/']], backtickStrings: true, singleQuotes: true, keywords: KW_JS };
    case '.py':
    case '.pyi':
    case '.pyw':
      return { id: 'py', label: 'Python', lineComments: ['#'], tripleDocQuotes: true, singleQuotes: true, keywords: KW_PY };
    case '.rs':
      return { id: 'rust', label: 'Rust', lineComments: ['//'], blockComments: [['/*', '*/']], keywords: KW_RUST };
    case '.go':
      return { id: 'go', label: 'Go', lineComments: ['//'], blockComments: [['/*', '*/']], backtickStrings: true, singleQuotes: true, keywords: KW_GO };
    case '.c':
    case '.h':
      return { id: 'c', label: 'C', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_C };
    case '.cpp':
    case '.cc':
    case '.cxx':
    case '.hpp':
    case '.hh':
    case '.hxx':
      return { id: 'cpp', label: 'C++', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_C };
    case '.java':
      return { id: 'java', label: 'Java', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_JVM };
    case '.kt':
    case '.kts':
      return { id: 'kotlin', label: 'Kotlin', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_JVM };
    case '.scala':
    case '.sc':
      return { id: 'scala', label: 'Scala', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_JVM };
    case '.cs':
      return { id: 'csharp', label: 'C#', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_JVM };
    case '.swift':
      return { id: 'swift', label: 'Swift', lineComments: ['//'], blockComments: [['/*', '*/']], keywords: KW_JVM };
    case '.dart':
      return { id: 'dart', label: 'Dart', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_JVM };
    case '.v':
    case '.vh':
      return { id: 'verilog', label: 'Verilog', lineComments: ['//'], blockComments: [['/*', '*/']], keywords: KW_HDL };
    case '.sv':
    case '.svh':
      return { id: 'systemverilog', label: 'SystemVerilog', lineComments: ['//'], blockComments: [['/*', '*/']], keywords: KW_HDL };
    case '.vhd':
    case '.vhdl':
      return { id: 'vhdl', label: 'VHDL', lineComments: ['--'], blockComments: [['/*', '*/']], caseInsensitiveKw: true, keywords: KW_VHDL };
    case '.tcl':
    case '.sdc':
    case '.upf':
      return { id: 'tcl', label: ext === '.sdc' ? 'SDC' : 'Tcl', lineComments: ['#'], keywords: KW_SH };
    case '.lib':
    case '.lef':
    case '.def':
      return { id: 'eda', label: ext.slice(1).toUpperCase(), lineComments: ['#', '//'], blockComments: [['/*', '*/']] };
    case '.sp':
    case '.spi':
    case '.cir':
    case '.cdl':
      return { id: 'spice', label: 'SPICE', lineComments: ['$'], starLineStartComment: true };
    case '.sh':
    case '.bash':
    case '.zsh':
    case '.fish':
      return { id: 'shell', label: 'Shell', lineComments: ['#'], singleQuotes: true, backtickStrings: true, keywords: KW_SH };
    case '.ps1':
    case '.psm1':
      return { id: 'powershell', label: 'PowerShell', lineComments: ['#'], blockComments: [['<#', '#>']], singleQuotes: true, caseInsensitiveKw: true, keywords: KW_PS };
    case '.sql':
      return { id: 'sql', label: 'SQL', lineComments: ['--'], blockComments: [['/*', '*/']], singleQuotes: true, caseInsensitiveKw: true, keywords: KW_SQL };
    case '.lua':
      return { id: 'lua', label: 'Lua', lineComments: ['--'], blockComments: [['--[[', ']]']], singleQuotes: true, keywords: KW_LUA };
    case '.rb':
    case '.rake':
    case '.gemspec':
      return { id: 'ruby', label: 'Ruby', lineComments: ['#'], blockComments: [['=begin', '=end']], singleQuotes: true, keywords: KW_RUBY };
    case '.php':
      return { id: 'php', label: 'PHP', lineComments: ['//', '#'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_PHP };
    case '.pl':
    case '.pm':
      return { id: 'perl', label: 'Perl', lineComments: ['#'], singleQuotes: true, keywords: KW_SH };
    case '.r':
      return { id: 'r', label: 'R', lineComments: ['#'], singleQuotes: true, keywords: KW_R };
    case '.jl':
      return { id: 'julia', label: 'Julia', lineComments: ['#'], blockComments: [['#=', '=#']], tripleDocQuotes: true, keywords: KW_JULIA };
    case '.hs':
      return { id: 'haskell', label: 'Haskell', lineComments: ['--'], blockComments: [['{-', '-}']], keywords: KW_HASKELL };
    case '.ex':
    case '.exs':
      return { id: 'elixir', label: 'Elixir', lineComments: ['#'], tripleDocQuotes: true, singleQuotes: true, keywords: KW_ELIXIR };
    case '.erl':
    case '.hrl':
      return { id: 'erlang', label: 'Erlang', lineComments: ['%'], singleQuotes: true };
    case '.tex':
    case '.sty':
    case '.bib':
      return { id: 'latex', label: 'LaTeX', lineComments: ['%'] };
    case '.m':
      return { id: 'matlab', label: 'MATLAB', lineComments: ['%'], blockComments: [['%{', '%}']], singleQuotes: true, keywords: KW_MATLAB };
    case '.nix':
      return { id: 'nix', label: 'Nix', lineComments: ['#'], blockComments: [['/*', '*/']], keywords: KW_NIX };
    case '.proto':
      return { id: 'proto', label: 'Protobuf', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_PROTO };
    case '.graphql':
    case '.gql':
      return { id: 'graphql', label: 'GraphQL', lineComments: ['#'] };
    case '.lisp':
    case '.cl':
    case '.el':
    case '.scm':
    case '.clj':
    case '.cljs':
      return { id: 'lisp', label: 'Lisp/Clojure', lineComments: [';'] };
    case '.s':
    case '.asm':
      return { id: 'asm', label: 'Assembly', lineComments: [';', '#', '//'], blockComments: [['/*', '*/']] };
    case '.css':
      return { id: 'css', label: 'CSS', lineComments: [], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_CSS };
    case '.scss':
    case '.less':
      return { id: 'scss', label: ext === '.less' ? 'Less' : 'SCSS', lineComments: ['//'], blockComments: [['/*', '*/']], singleQuotes: true, keywords: KW_CSS };
    case '.html':
    case '.htm':
    case '.xml':
    case '.svg':
    case '.vue':
    case '.svelte':
      return { id: 'html', label: ext.slice(1).toUpperCase(), lineComments: [], blockComments: [['<!--', '-->']], specialMode: 'html' };
    case '.json':
      return { id: 'json', label: 'JSON', lineComments: [], specialMode: 'json' };
    case '.jsonc':
      return { id: 'jsonc', label: 'JSONC', lineComments: ['//'], blockComments: [['/*', '*/']], specialMode: 'json' };
    case '.yaml':
    case '.yml':
      return { id: 'yaml', label: 'YAML', lineComments: ['#'], specialMode: 'yaml' };
    case '.toml':
    case '.ini':
    case '.cfg':
    case '.conf':
    case '.properties':
      return { id: 'toml', label: ext.slice(1).toUpperCase(), lineComments: ['#', ';'], singleQuotes: true };
    case '.md':
    case '.mdx':
      return { id: 'md', label: 'Markdown', lineComments: [], blockComments: [['<!--', '-->']], specialMode: 'md' };
    case '.diff':
    case '.patch':
      return { id: 'diff', label: 'Diff', lineComments: [], specialMode: 'diff' };
    default:
      return { id: 'plain', label: ext ? ext.slice(1).toUpperCase() : 'Plain Text', lineComments: [], specialMode: 'plain' };
  }
}

const LANG_DOT_COLORS: Record<string, string> = {
  ts: '#3178c6', tsx: '#3178c6', js: '#f1e05a', jsx: '#61dafb', py: '#3572a5',
  rust: '#dea584', go: '#00add8', c: '#555555', cpp: '#f34b7d', java: '#b07219',
  kotlin: '#a97bff', scala: '#c22d40', csharp: '#178600', swift: '#f05138', dart: '#00b4ab',
  verilog: '#b2b7f8', systemverilog: '#dae1c2', vhdl: '#adb2cb', tcl: '#e4cc98', eda: '#8b5cf6', spice: '#c084fc',
  shell: '#89e051', powershell: '#012456', sql: '#e38c00', lua: '#000080', ruby: '#701516',
  php: '#4f5d95', perl: '#0298c3', r: '#198ce7', julia: '#a270ba', haskell: '#5e5086',
  elixir: '#6e4a7e', erlang: '#b83998', latex: '#3d6117', matlab: '#e16737', nix: '#7e7eff',
  proto: '#3b82f6', graphql: '#e10098', lisp: '#3fb68b', asm: '#6e4c13',
  css: '#563d7c', scss: '#c6538c', html: '#e34c26', json: '#eab308', jsonc: '#eab308',
  yaml: '#cb171e', toml: '#9c4221', md: '#0ea5e9', diff: '#22c55e',
  makefile: '#427819', dockerfile: '#384d54', cmake: '#da3434', ignore: '#f05032', dotenv: '#eab308',
};

export function getLanguageDisplayName(ext: string, name = ''): string {
  return detectLangSpec(ext, name).label;
}

export function getLanguageAccentColor(ext: string, name = ''): string {
  const id = detectLangSpec(ext, name).id;
  if (ext === '.csv' || ext === '.tsv') return '#10b981';
  return LANG_DOT_COLORS[id] ?? '#8b949e';
}

interface ScanState {
  blockEnd: string | null;
  blockClass: 'tok-cmt' | 'tok-str';
}

function isIdentStart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
}

function isIdentPart(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 36;
}

function isDigit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 48 && c <= 57;
}

function scanSpecialLine(line: string, spec: LangSpec, state: ScanState): string {
  if (spec.specialMode === 'plain' || line.length > 3000) {
    return escapeHtml(line);
  }

  if (spec.specialMode === 'diff') {
    const esc = escapeHtml(line);
    if (line.startsWith('+++') || line.startsWith('---')) return `<span class="tok-meta">${esc}</span>`;
    if (line.startsWith('@@')) return `<span class="tok-hunk">${esc}</span>`;
    if (line.startsWith('+')) return `<span class="tok-add">${esc}</span>`;
    if (line.startsWith('-')) return `<span class="tok-del">${esc}</span>`;
    if (line.startsWith('diff ') || line.startsWith('index ') || line.startsWith('# ')) return `<span class="tok-cmt">${esc}</span>`;
    return esc;
  }

  if (spec.specialMode === 'md') {
    if (state.blockEnd) {
      const endIdx = line.indexOf(state.blockEnd);
      if (endIdx < 0) return `<span class="tok-cmt">${escapeHtml(line)}</span>`;
      const endPos = endIdx + state.blockEnd.length;
      state.blockEnd = null;
      return `<span class="tok-cmt">${escapeHtml(line.slice(0, endPos))}</span>${scanSpecialLine(line.slice(endPos), spec, state)}`;
    }
    const cmtStart = line.indexOf('<!--');
    if (cmtStart >= 0) {
      const before = escapeHtml(line.slice(0, cmtStart));
      const cmtEnd = line.indexOf('-->', cmtStart + 4);
      if (cmtEnd >= 0) {
        return `${before}<span class="tok-cmt">${escapeHtml(line.slice(cmtStart, cmtEnd + 3))}</span>${escapeHtml(line.slice(cmtEnd + 3))}`;
      }
      state.blockEnd = '-->';
      state.blockClass = 'tok-cmt';
      return `${before}<span class="tok-cmt">${escapeHtml(line.slice(cmtStart))}</span>`;
    }
    const esc = escapeHtml(line);
    if (/^\s*#{1,6}\s/.test(line)) return `<span class="tok-kw">${esc}</span>`;
    if (/^\s*```/.test(line)) return `<span class="tok-cmt">${esc}</span>`;
    if (/^\s*>\s?/.test(line)) return `<span class="tok-str">${esc}</span>`;
    return esc
      .replace(/`([^`]+)`/g, '<span class="tok-str">`$1`</span>')
      .replace(/\*\*([^*]+)\*\*/g, '<span class="tok-type">**$1**</span>');
  }

  if (spec.specialMode === 'yaml') {
    // Respect strings before `#` comments.
    let commentIdx = -1;
    let quote: string | null = null;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quote) {
        if (ch === '\\' && quote === '"') { i++; continue; }
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        commentIdx = i;
        break;
      }
    }
    const mainPart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
    const cmtPart = commentIdx >= 0 ? `<span class="tok-cmt">${escapeHtml(line.slice(commentIdx))}</span>` : '';
    const kv = /^(\s*-?\s*)([\w./-]+)(\s*:\s*)(.*)$/.exec(mainPart);
    if (kv) {
      const val = kv[4];
      let valHtml = escapeHtml(val);
      if (/^(true|false|null|~)$/i.test(val.trim())) valHtml = `<span class="tok-kw">${valHtml}</span>`;
      else if (/^-?\d+(\.\d+)?$/.test(val.trim())) valHtml = `<span class="tok-num">${valHtml}</span>`;
      else if (/^["'].*["']$/.test(val.trim())) valHtml = `<span class="tok-str">${valHtml}</span>`;
      return `${escapeHtml(kv[1])}<span class="tok-key">${escapeHtml(kv[2])}</span>${escapeHtml(kv[3])}${valHtml}${cmtPart}`;
    }
    return `${escapeHtml(mainPart)}${cmtPart}`;
  }

  if (spec.specialMode === 'html') {
    let out = '';
    let i = 0;
    const len = line.length;
    while (i < len) {
      if (state.blockEnd) {
        const endIdx = line.indexOf(state.blockEnd, i);
        if (endIdx < 0) {
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
        const endPos = endIdx + state.blockEnd.length;
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
        state.blockEnd = null;
        i = endPos;
        continue;
      }
      if (line.startsWith('<!--', i)) {
        const endIdx = line.indexOf('-->', i + 4);
        if (endIdx < 0) {
          state.blockEnd = '-->';
          state.blockClass = 'tok-cmt';
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endIdx + 3))}</span>`;
        i = endIdx + 3;
        continue;
      }
      const nextOpen = line.indexOf('<', i);
      if (nextOpen < 0) {
        out += escapeHtml(line.slice(i));
        break;
      }
      if (nextOpen > i) {
        out += escapeHtml(line.slice(i, nextOpen));
        i = nextOpen;
        continue;
      }
      if (line.startsWith('<!--', i)) continue;
      const tagMatch = /^(<\/?)([\w:-]+)([^>]*?)(\/?>)/.exec(line.slice(i));
      if (tagMatch) {
        const attrs = escapeHtml(tagMatch[3]).replace(
          /([\w:@.-]+)(=)(&quot;.*?&quot;|&#39;.*?&#39;)/g,
          '<span class="tok-key">$1</span>$2<span class="tok-str">$3</span>',
        );
        out += `${escapeHtml(tagMatch[1])}<span class="tok-kw">${escapeHtml(tagMatch[2])}</span>${attrs}${escapeHtml(tagMatch[4])}`;
        i += tagMatch[0].length;
      } else {
        out += '&lt;';
        i++;
      }
    }
    return out;
  }

  // JSON / JSONC (supports // and /* */ in JSONC)
  let out = '';
  let i = 0;
  const len = line.length;
  const allowComments = spec.lineComments.length > 0;
  while (i < len) {
    if (state.blockEnd) {
      const endIdx = line.indexOf(state.blockEnd, i);
      if (endIdx < 0) {
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
        return out;
      }
      const endPos = endIdx + state.blockEnd.length;
      out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
      state.blockEnd = null;
      i = endPos;
      continue;
    }
    if (allowComments && line.startsWith('//', i)) {
      out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
      return out;
    }
    if (allowComments && line.startsWith('/*', i)) {
      const endIdx = line.indexOf('*/', i + 2);
      if (endIdx < 0) {
        state.blockEnd = '*/';
        state.blockClass = 'tok-cmt';
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
        return out;
      }
      out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endIdx + 2))}</span>`;
      i = endIdx + 2;
      continue;
    }
    if (line[i] === '"') {
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\') { j += 2; continue; }
        if (line[j] === '"') { j++; break; }
        j++;
      }
      const str = line.slice(i, j);
      const rest = line.slice(j);
      const isKey = /^\s*:/.test(rest);
      out += `<span class="${isKey ? 'tok-key' : 'tok-str'}">${escapeHtml(str)}</span>`;
      i = j;
      continue;
    }
    const numMatch = /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(line.slice(i));
    if (numMatch && (i === 0 || !isIdentPart(line[i - 1]))) {
      out += `<span class="tok-num">${escapeHtml(numMatch[0])}</span>`;
      i += numMatch[0].length;
      continue;
    }
    const litMatch = /^(true|false|null)\b/.exec(line.slice(i));
    if (litMatch && (i === 0 || !isIdentPart(line[i - 1]))) {
      out += `<span class="tok-kw">${litMatch[0]}</span>`;
      i += litMatch[0].length;
      continue;
    }
    out += escapeHtml(line[i]);
    i++;
  }
  return out;
}

function scanCodeLine(line: string, spec: LangSpec, state: ScanState): string {
  if (spec.specialMode) return scanSpecialLine(line, spec, state);
  if (line.length > 3000) return escapeHtml(line);

  // SPICE `*` full-line comments
  if (spec.starLineStartComment && /^\s*\*/.test(line)) {
    return `<span class="tok-cmt">${escapeHtml(line)}</span>`;
  }

  const len = line.length;
  let i = 0;
  let out = '';

  while (i < len) {
    // 1. Inside an open multi-line block comment or docstring
    if (state.blockEnd) {
      const endToken = state.blockEnd;
      let searchFrom = i;
      let found = -1;
      while (searchFrom < len) {
        const idx = line.indexOf(endToken, searchFrom);
        if (idx < 0) break;
        // Count preceding backslashes so escaped \"\"\" does not close a docstring prematurely.
        let bs = 0;
        for (let k = idx - 1; k >= i && line[k] === '\\'; k--) bs++;
        if (bs % 2 === 0) {
          found = idx;
          break;
        }
        searchFrom = idx + 1;
      }
      if (found < 0) {
        out += `<span class="${state.blockClass}">${escapeHtml(line.slice(i))}</span>`;
        return out;
      }
      const endPos = found + endToken.length;
      out += `<span class="${state.blockClass}">${escapeHtml(line.slice(i, endPos))}</span>`;
      state.blockEnd = null;
      i = endPos;
      continue;
    }

    // 2. Multi-line block comment start (/*, --[[, <#, {-, #=, =begin)
    if (spec.blockComments) {
      let matchedBlock = false;
      for (const [open, close] of spec.blockComments) {
        if (open === '=begin' && i !== 0) continue;
        if (line.startsWith(open, i)) {
          const endIdx = line.indexOf(close, i + open.length);
          if (endIdx < 0) {
            state.blockEnd = close;
            state.blockClass = 'tok-cmt';
            out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
            return out;
          }
          const endPos = endIdx + close.length;
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
          i = endPos;
          matchedBlock = true;
          break;
        }
      }
      if (matchedBlock) continue;
    }

    // 3. Python/Julia/Elixir triple-quoted docstrings ("""...""" or '''...''') -> styled as comment/docstring!
    if (spec.tripleDocQuotes) {
      let prefixLen = 0;
      const ch = line[i];
      if ((ch === 'r' || ch === 'R' || ch === 'u' || ch === 'U' || ch === 'f' || ch === 'F' || ch === 'b' || ch === 'B') && i + 3 < len) {
        if (line.startsWith('"""', i + 1) || line.startsWith("'''", i + 1)) {
          prefixLen = 1;
        }
      }
      const startQuote = line.slice(i + prefixLen, i + prefixLen + 3);
      if (startQuote === '"""' || startQuote === "'''") {
        let searchFrom = i + prefixLen + 3;
        let found = -1;
        while (searchFrom < len) {
          const idx = line.indexOf(startQuote, searchFrom);
          if (idx < 0) break;
          let bs = 0;
          for (let k = idx - 1; k >= i && line[k] === '\\'; k--) bs++;
          if (bs % 2 === 0) {
            found = idx;
            break;
          }
          searchFrom = idx + 1;
        }
        if (found < 0) {
          state.blockEnd = startQuote;
          state.blockClass = 'tok-cmt';
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
        const endPos = found + 3;
        out += `<span class="tok-cmt">${escapeHtml(line.slice(i, endPos))}</span>`;
        i = endPos;
        continue;
      }
    }

    // 4. Single-line comments (checked before identifiers/strings when not inside a string)
    if (spec.lineComments.length > 0) {
      for (const lc of spec.lineComments) {
        if (line.startsWith(lc, i)) {
          out += `<span class="tok-cmt">${escapeHtml(line.slice(i))}</span>`;
          return out;
        }
      }
    }

    const ch = line[i];

    // 5. Quoted strings ("...", '...', `...`)
    if (ch === '"' || (ch === "'" && spec.singleQuotes) || (ch === '`' && spec.backtickStrings)) {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (line[j] === '\\') { j += 2; continue; }
        if (line[j] === quote) { j++; break; }
        j++;
      }
      out += `<span class="tok-str">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // 6. Decorators / Preprocessor / Macros (@decorator, #include)
    if ((ch === '@' || (ch === '#' && (spec.id === 'c' || spec.id === 'cpp' || spec.id === 'csharp'))) && i + 1 < len && isIdentStart(line[i + 1])) {
      let j = i + 2;
      while (j < len && isIdentPart(line[j])) j++;
      out += `<span class="tok-dec">${escapeHtml(line.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // 7. Numbers (including hex 0x..., Verilog literals 8'hFF)
    if (isDigit(ch) && (i === 0 || !isIdentPart(line[i - 1]))) {
      const m = /^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d+'[bBdDhHoO][0-9a-fA-FxXzZ_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)/.exec(line.slice(i));
      if (m) {
        out += `<span class="tok-num">${escapeHtml(m[0])}</span>`;
        i += m[0].length;
        continue;
      }
    }

    // 8. Identifiers: constants, keywords, function calls/defs, types, properties
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < len && isIdentPart(line[j])) j++;
      const word = line.slice(i, j);
      const lookup = spec.caseInsensitiveKw ? word.toLowerCase() : word;
      let k = j;
      while (k < len && line[k] === ' ') k++;
      const followedByParen = k < len && line[k] === '(';

      if (word === 'true' || word === 'false' || word === 'null' || word === 'undefined' || word === 'True' || word === 'False' || word === 'None' || word === 'nil' || word === 'nullptr' || word === 'NULL' || word === 'self' || word === 'cls' || word === 'this' || word === 'super') {
        out += `<span class="tok-const">${escapeHtml(word)}</span>`;
      } else if (spec.keywords?.has(lookup)) {
        out += `<span class="tok-kw">${escapeHtml(word)}</span>`;
      } else if (followedByParen) {
        out += `<span class="tok-fn">${escapeHtml(word)}</span>`;
      } else if (/^_?[A-Z][A-Z0-9_]{1,}$/.test(word)) {
        out += `<span class="tok-const">${escapeHtml(word)}</span>`;
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && word.length > 1) {
        out += `<span class="tok-type">${escapeHtml(word)}</span>`;
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }

    // 9. Multi-char & key operators (=>, ->, ::, ==, !=, <=, >=, :=, &&, ||)
    const two = line.slice(i, i + 2);
    if (two === '=>' || two === '->' || two === '::' || two === '==' || two === '!=' || two === '<=' || two === '>=' || two === ':=' || two === '&&' || two === '||' || two === '+=' || two === '-=') {
      out += `<span class="tok-op">${escapeHtml(two)}</span>`;
      i += 2;
      continue;
    }
    if (ch === '=' || ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '!' || ch === '|' || ch === '&' || ch === '?') {
      out += `<span class="tok-op">${escapeHtml(ch)}</span>`;
      i++;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }

  return out;
}

/**
 * Highlight all lines of a document preserving multi-line comment/docstring state.
 */
export function highlightLines(content: string, ext: string, name = ''): string[] {
  const spec = detectLangSpec(ext, name);
  const lines = content.split('\n');
  const effectiveSpec: LangSpec =
    lines.length > 4500 ? { id: 'plain', label: spec.label, lineComments: [], specialMode: 'plain' } : spec;

  const state: ScanState = { blockEnd: null, blockClass: 'tok-cmt' };
  const out = new Array<string>(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].endsWith('\r') ? lines[i].slice(0, -1) : lines[i];
    out[i] = scanCodeLine(rawLine, effectiveSpec, state);
  }
  return out;
}

/**
 * Render source code lines with gutter line numbers (used for read-only / truncated files).
 */
export function renderHighlightedCode(
  content: string,
  ext: string,
  name: string,
  highlightLine?: number,
): string {
  const highlighted = highlightLines(content, ext, name);
  const rows = new Array<string>(highlighted.length);
  for (let i = 0; i < highlighted.length; i++) {
    const ln = i + 1;
    const isHit = highlightLine === ln;
    const html = highlighted[i].length === 0 ? '&nbsp;' : highlighted[i];
    rows[i] =
      `<div class="code-line${isHit ? ' is-highlight' : ''}" data-line="${ln}">` +
      `<span class="ln">${ln}</span><span class="lc">${html}</span></div>`;
  }
  return rows.join('');
}

/**
 * Render exact character-aligned HTML for the live syntax-highlighted code editor overlay.
 * Preserves exact newline structure so transparent textarea caret aligns pixel-for-pixel.
 */
export function renderEditorHighlightHtml(
  content: string,
  ext: string,
  name: string,
  highlightLine?: number,
): string {
  const highlighted = highlightLines(content, ext, name);
  if (highlightLine && highlightLine >= 1 && highlightLine <= highlighted.length) {
    highlighted[highlightLine - 1] = `<mark class="ed-hit">${highlighted[highlightLine - 1] || ' '}</mark>`;
  }
  // Trailing newline ensures <pre> scrolls identically when textarea ends with a blank line.
  return highlighted.join('\n') + '\n';
}

export function renderDiffHtml(diff: string): string {
  const spec = detectLangSpec('.diff');
  const state: ScanState = { blockEnd: null, blockClass: 'tok-cmt' };
  const lines = diff.split('\n');
  return lines
    .map((line, idx) => {
      const raw = line.endsWith('\r') ? line.slice(0, -1) : line;
      let rowCls = 'diff-ctx';
      if (raw.startsWith('+++') || raw.startsWith('---') || raw.startsWith('diff ') || raw.startsWith('index ')) {
        rowCls = 'diff-meta';
      } else if (raw.startsWith('@@')) {
        rowCls = 'diff-hunk';
      } else if (raw.startsWith('+')) {
        rowCls = 'diff-add';
      } else if (raw.startsWith('-')) {
        rowCls = 'diff-del';
      }
      return `<div class="code-line ${rowCls}"><span class="ln">${idx + 1}</span><span class="lc">${scanCodeLine(raw || ' ', spec, state)}</span></div>`;
    })
    .join('');
}

function renderInlineMarkdown(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  out = out.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return out;
}

const FENCE_LANG_TO_EXT: Record<string, { ext: string; name?: string }> = {
  py: { ext: '.py' }, python: { ext: '.py' },
  ts: { ext: '.ts' }, typescript: { ext: '.ts' },
  tsx: { ext: '.tsx' }, jsx: { ext: '.jsx' },
  js: { ext: '.js' }, javascript: { ext: '.js' }, mjs: { ext: '.mjs' }, cjs: { ext: '.cjs' },
  rs: { ext: '.rs' }, rust: { ext: '.rs' },
  go: { ext: '.go' }, golang: { ext: '.go' },
  c: { ext: '.c' }, cpp: { ext: '.cpp' }, 'c++': { ext: '.cpp' }, cxx: { ext: '.cpp' },
  cs: { ext: '.cs' }, csharp: { ext: '.cs' }, 'c#': { ext: '.cs' },
  java: { ext: '.java' }, kt: { ext: '.kt' }, kotlin: { ext: '.kt' }, scala: { ext: '.scala' }, swift: { ext: '.swift' }, dart: { ext: '.dart' },
  v: { ext: '.v' }, verilog: { ext: '.v' }, sv: { ext: '.sv' }, systemverilog: { ext: '.sv' }, vhdl: { ext: '.vhd' },
  tcl: { ext: '.tcl' }, sdc: { ext: '.sdc' }, spice: { ext: '.sp' },
  sh: { ext: '.sh' }, shell: { ext: '.sh' }, bash: { ext: '.sh' }, zsh: { ext: '.sh' }, fish: { ext: '.sh' },
  ps1: { ext: '.ps1' }, powershell: { ext: '.ps1' },
  sql: { ext: '.sql' }, lua: { ext: '.lua' }, rb: { ext: '.rb' }, ruby: { ext: '.rb' },
  php: { ext: '.php' }, pl: { ext: '.pl' }, perl: { ext: '.pl' }, r: { ext: '.r' },
  jl: { ext: '.jl' }, julia: { ext: '.jl' }, hs: { ext: '.hs' }, haskell: { ext: '.hs' },
  ex: { ext: '.ex' }, elixir: { ext: '.ex' }, erl: { ext: '.erl' }, erlang: { ext: '.erl' },
  tex: { ext: '.tex' }, latex: { ext: '.tex' }, matlab: { ext: '.m' }, nix: { ext: '.nix' },
  proto: { ext: '.proto' }, protobuf: { ext: '.proto' }, graphql: { ext: '.graphql' }, gql: { ext: '.gql' },
  lisp: { ext: '.lisp' }, clojure: { ext: '.clj' }, asm: { ext: '.asm' },
  css: { ext: '.css' }, scss: { ext: '.scss' }, less: { ext: '.less' },
  html: { ext: '.html' }, xml: { ext: '.xml' }, svg: { ext: '.svg' }, vue: { ext: '.vue' }, svelte: { ext: '.svelte' },
  json: { ext: '.json' }, jsonc: { ext: '.jsonc' }, yaml: { ext: '.yaml' }, yml: { ext: '.yml' },
  toml: { ext: '.toml' }, ini: { ext: '.ini' }, md: { ext: '.md' }, markdown: { ext: '.md' }, diff: { ext: '.diff' }, patch: { ext: '.patch' },
  dockerfile: { ext: '', name: 'Dockerfile' }, docker: { ext: '', name: 'Dockerfile' },
  makefile: { ext: '', name: 'Makefile' }, make: { ext: '', name: 'Makefile' },
  cmake: { ext: '.cmake', name: 'CMakeLists.txt' },
};

/**
 * Lightweight, XSS-safe Markdown preview renderer with stateful syntax highlighting inside code blocks.
 */
export function renderMarkdownPreview(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    const fence = /^```([\w+#.-]*)/.exec(line.trim());
    if (fence) {
      const langKey = (fence[1] || '').toLowerCase();
      const mapped = FENCE_LANG_TO_EXT[langKey];
      const langExt = mapped ? mapped.ext : (langKey ? `.${langKey}` : '');
      const langName = mapped?.name ?? (fence[1] || '');
      const rawBlock: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        rawBlock.push(lines[i]);
        i++;
      }
      i++;
      const highlighted = highlightLines(rawBlock.join('\n'), langExt, langName);
      const langBadge = fence[1] ? `<div class="md-code-lang">${escapeHtml(fence[1])}</div>` : '';
      out.push(`<div class="md-code-block">${langBadge}<pre class="md-pre"><code>${highlighted.join('\n')}</code></pre></div>`);
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line.trim())) {
      out.push('<hr/>');
      i++;
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      const lvl = heading[1].length;
      out.push(`<h${lvl}>${renderInlineMarkdown(heading[2])}</h${lvl}>`);
      i++;
      continue;
    }

    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(`<blockquote>${quoteLines.map((l) => renderInlineMarkdown(l)).join('<br/>')}</blockquote>`);
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseCells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseCells(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        bodyRows.push(parseCells(lines[i]));
        i++;
      }
      out.push(
        `<div class="md-table-wrap"><table><thead><tr>${headers.map((h) => `<th>${renderInlineMarkdown(h)}</th>`).join('')}</tr></thead>` +
          `<tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdown(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
      );
      continue;
    }

    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const tag = ordered ? 'ol' : 'ul';
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, '');
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(text);
        if (task) {
          const checked = task[1].toLowerCase() === 'x';
          items.push(`<li class="md-task"><input type="checkbox" disabled ${checked ? 'checked' : ''}/> ${renderInlineMarkdown(task[2])}</li>`);
        } else {
          items.push(`<li>${renderInlineMarkdown(text)}</li>`);
        }
        i++;
      }
      out.push(`<${tag}>${items.join('')}</${tag}>`);
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,6}\s|```|>|\s*([-*+]|\d+\.)\s|(\*{3,}|-{3,}|_{3,})\s*$)/.test(lines[i])
    ) {
      para.push(lines[i]);
      i++;
    }
    out.push(`<p>${para.map((l) => renderInlineMarkdown(l)).join('<br/>')}</p>`);
  }

  return `<article class="md-preview">${out.join('')}</article>`;
}

function parseDelimitedRows(text: string, delimiter: string, maxRows = 500): { rows: string[][]; truncated: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let truncated = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
        if (rows.length >= maxRows + 1) {
          truncated = true;
          break;
        }
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (!truncated && (field !== '' || row.length > 0)) {
    row.push(field);
    rows.push(row);
  }
  return { rows, truncated };
}

/**
 * Render CSV / TSV text as a sleek sticky-header data table preview.
 */
export function renderCsvTablePreview(content: string, isTsv = false): string {
  const { rows, truncated } = parseDelimitedRows(content, isTsv ? '\t' : ',', 400);
  if (rows.length === 0) {
    return '<div class="empty-state">Empty table</div>';
  }
  const headers = rows[0];
  const body = rows.slice(1);
  const colCount = Math.max(headers.length, ...body.slice(0, 50).map((r) => r.length));
  const paddedHeaders = Array.from({ length: colCount }, (_, idx) => headers[idx] ?? `Col ${idx + 1}`);

  const headHtml = `<tr><th class="csv-rn">#</th>${paddedHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;
  const bodyHtml = body
    .map(
      (r, idx) =>
        `<tr><td class="csv-rn">${idx + 1}</td>${Array.from(
          { length: colCount },
          (_, c) => `<td>${escapeHtml(r[c] ?? '')}</td>`,
        ).join('')}</tr>`,
    )
    .join('');

  const footer = truncated
    ? `<div class="csv-footer">Showing first 400 rows (${colCount} columns)</div>`
    : `<div class="csv-footer">${body.length} rows · ${colCount} columns</div>`;

  return `<div class="csv-preview-wrap"><table class="csv-table"><thead>${headHtml}</thead><tbody>${bodyHtml}</tbody></table>${footer}</div>`;
}
