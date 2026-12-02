#!/usr/bin/env bash
# validate.sh - run all applicable German e-invoice validators on one file.
#
#   PDF: Mustang validate (PDF/A + XMP + schematron), veraPDF PDF/A-3b,
#        extract embedded XML, KoSIT validator (XRechnung configuration)
#   XML: Mustang validate, KoSIT validator
#
# Usage: validate.sh [-q] <file.pdf|file.xml>
#   -q   only print the PASS/FAIL lines (no error details)
# Reports: <input>.validation/ next to the input file.
# Exit:    0 all validators passed, 1 at least one failed, 2 usage/setup error.
# Env:     MAX_MSGS (default 15) error lines shown per validator.

set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MUSTANG_JAR="$(ls "$HERE"/mustang/Mustang-CLI-*.jar 2>/dev/null | sort -V | tail -1)"
KOSIT_JAR="$(ls "$HERE"/kosit/validator-*-standalone.jar 2>/dev/null | sort -V | tail -1)"
KOSIT_CFG="$HERE/xr-config"
VERAPDF="$HERE/verapdf/verapdf"
MAX_MSGS="${MAX_MSGS:-15}"
QUIET=0

[ "${1:-}" = "-q" ] && { QUIET=1; shift; }
[ $# -eq 1 ] || { echo "usage: $0 [-q] <file.pdf|file.xml>" >&2; exit 2; }
IN="$1"
[ -f "$IN" ] || { echo "no such file: $IN" >&2; exit 2; }
for f in "$MUSTANG_JAR" "$KOSIT_JAR" "$KOSIT_CFG/scenarios.xml" "$VERAPDF"; do
  [ -e "$f" ] || { echo "validator component missing: $f" >&2; exit 2; }
done

IN="$(cd "$(dirname "$IN")" && pwd)/$(basename "$IN")"
OUT="$IN.validation"
mkdir -p "$OUT" || exit 2
# quiet JVM: keep proxy/truststore banners out of the reports
unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS
RC=0
JENC="-Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8 -Dstderr.encoding=UTF-8"

# Detect type by content, not by extension.
if [ "$(head -c 5 "$IN")" = "%PDF-" ]; then KIND=pdf; else KIND=xml; fi

line() { # name status detail
  printf '%-8s %-4s %s\n' "$1" "$2" "$3"
}
msgs() { # print error lines (stdin), indented and capped
  [ "$QUIET" = 1 ] && { cat >/dev/null; return; }
  awk -v max="$MAX_MSGS" 'NF { n++; if (n <= max) print "    " $0 }
       END { if (n > max) print "    ... " (n - max) " more, see report" }'
}

# ---------------------------------------------------------------- Mustang
run_mustang() {
  local rep="$OUT/mustang-report.xml" log="$OUT/mustang.log" t0=$SECONDS
  ( cd "$OUT" && java $JENC -Xss4m -jar "$MUSTANG_JAR" --action validate --source "$IN" \
      --disable-file-logging >"$rep" 2>"$log" )
  local erc=$?
  python3 -I - "$rep" "$erc" >"$OUT/mustang.summary" <<'PY'
import re, sys, html
txt = open(sys.argv[1], encoding="utf-8", errors="replace").read()
st = re.findall(r'<summary status="(\w+)"\s*/>', txt)
ok = bool(st) and st[-1] == "valid" and sys.argv[2] == "0"
prof = re.search(r"<profile>([^<]*)</profile>", txt)
pdf = re.search(r"<pdf>ValidationResult \[flavour=(\w+).*?isCompliant=(\w+)", txt, re.S)
info = []
if prof: info.append("profile=" + prof.group(1))
if pdf: info.append("pdfa=%s/%s" % (pdf.group(1), "ok" if pdf.group(2) == "true" else "NOT compliant"))
n = lambda tag: len(re.findall(r"<%s\b" % tag, txt))
info.append("errors=%d warnings=%d notices=%d" % (n("error"), n("warning"), n("notice")))
print("PASS" if ok else "FAIL")
print(" ".join(info))
if not ok:
    for tag in ("exception", "error"):
        for m in re.finditer(r"<%s\b([^>]*)>(.*?)</%s>" % (tag, tag), txt, re.S):
            t = " ".join(html.unescape(m.group(2)).split())
            t = re.sub(r"\s*from /xslt/\S+\)$", "", t)
            print("%s: %s" % (tag, t[:400]))
    if not st:
        print("no report produced (exit code %s), see mustang.log" % sys.argv[2])
PY
  line Mustang "$(sed -n 1p "$OUT/mustang.summary")" "$(sed -n 2p "$OUT/mustang.summary") ($((SECONDS - t0))s)"
  if [ "$(sed -n 1p "$OUT/mustang.summary")" != PASS ]; then
    RC=1; sed -n '3,$p' "$OUT/mustang.summary" | msgs
  fi
}

# ---------------------------------------------------------------- veraPDF
run_verapdf() {
  local rep="$OUT/verapdf-report.xml" log="$OUT/verapdf.log" t0=$SECONDS
  "$VERAPDF" -f 3b --format xml "$IN" >"$rep" 2>"$log"
  local erc=$?
  python3 -I - "$rep" "$erc" >"$OUT/verapdf.summary" <<'PY'
import re, sys, html
txt = open(sys.argv[1], encoding="utf-8", errors="replace").read()
m = re.search(r'<validationReport\b[^>]*isCompliant="(\w+)"', txt)
d = re.search(r'<details passedRules="(\d+)" failedRules="(\d+)" passedChecks="(\d+)" failedChecks="(\d+)"', txt)
ok = bool(m) and m.group(1) == "true"
print("PASS" if ok else "FAIL")
print("PDF/A-3b " + ("rules passed=%s failed=%s, checks failed=%s" % (d.group(1), d.group(2), d.group(4)) if d else "no validation report"))
if not ok:
    for r in re.finditer(r'<rule\b([^>]*status="failed"[^>]*)>(.*?)</rule>', txt, re.S):
        a = dict(re.findall(r'(\w+)="([^"]*)"', r.group(1)))
        desc = re.search(r"<description>(.*?)</description>", r.group(2), re.S)
        print("%s clause %s test %s (%s x): %s" % (a.get("specification"), a.get("clause"), a.get("testNumber"),
              a.get("failedChecks"), " ".join(html.unescape(desc.group(1)).split())[:300] if desc else ""))
    for e in re.finditer(r"<(?:taskException|exceptionMessage)\b[^>]*>(.*?)</", txt, re.S):
        print("exception: " + " ".join(html.unescape(e.group(1)).split())[:300])
    if not m:
        print("veraPDF produced no validation report (exit code %s), see verapdf.log" % sys.argv[2])
PY
  line veraPDF "$(sed -n 1p "$OUT/verapdf.summary")" "$(sed -n 2p "$OUT/verapdf.summary") ($((SECONDS - t0))s)"
  if [ "$(sed -n 1p "$OUT/verapdf.summary")" != PASS ]; then
    RC=1; sed -n '3,$p' "$OUT/verapdf.summary" | msgs
  fi
}

# ---------------------------------------------------------------- KoSIT
run_kosit() { # $1 = xml file
  local xml="$1" log="$OUT/kosit.log" t0=$SECONDS
  local rep="$OUT/kosit/$(basename "${xml%.*}")-report.xml"
  mkdir -p "$OUT/kosit"
  java $JENC -jar "$KOSIT_JAR" -s "$KOSIT_CFG/scenarios.xml" -r "$KOSIT_CFG" \
      -o "$OUT/kosit" -h "$xml" >"$log" 2>&1
  local erc=$?
  python3 -I - "$rep" "$erc" "$xml" >"$OUT/kosit.summary" <<'PY'
import re, sys, html, os
rep, erc, xml = sys.argv[1:4]
txt = open(rep, encoding="utf-8", errors="replace").read() if os.path.exists(rep) else ""
src = open(xml, encoding="utf-8", errors="replace").read()
spec = re.search(r"GuidelineSpecifiedDocumentContextParameter>\s*<[\w:]*ID>([^<]*)<", src) or \
       re.search(r"CustomizationID>([^<]*)<", src)
spec = spec.group(1).strip() if spec else "?"
scen = re.search(r"<s:scenario>.*?<s:name>([^<]*)</s:name>", txt, re.S)
accept = "<rep:accept" in txt and "<rep:reject" not in txt
ok = accept and erc == "0"
print("PASS" if ok else "FAIL")
cnt = lambda lvl: len(re.findall(r'<rep:message\b[^>]*level="%s"' % lvl, txt))
print("scenario=%s; errors=%d warnings=%d" % (scen.group(1) if scen else "NONE MATCHED", cnt("error"), cnt("warning")))
if not ok:
    if not txt:
        print("no report produced (exit code %s), see kosit.log" % erc)
    elif not scen:
        print("no scenario matches specification identifier '%s' (root element/namespace or BT-24 not covered by scenarios.xml)" % spec)
    seen = set()
    for m in re.finditer(r"<rep:message\b([^>]*)>(.*?)</rep:message>", txt, re.S):
        a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1)))
        if a.get("level") != "error": continue
        t = "[%s] %s" % (a.get("code", ""), " ".join(html.unescape(m.group(2)).split())[:400])
        if t not in seen:
            seen.add(t); print(t)
    for m in re.finditer(r"<s:xmlSyntaxError>.*?<s:message>(.*?)</s:message>", txt, re.S):
        t = "[XSD] " + " ".join(html.unescape(m.group(1)).split())[:400]
        if t not in seen:
            seen.add(t); print(t)
PY
  line KoSIT "$(sed -n 1p "$OUT/kosit.summary")" "$(sed -n 2p "$OUT/kosit.summary") ($((SECONDS - t0))s)"
  if [ "$(sed -n 1p "$OUT/kosit.summary")" != PASS ]; then
    RC=1; sed -n '3,$p' "$OUT/kosit.summary" | msgs
  fi
}

# ---------------------------------------------------------------- extract
extract_xml() { # prints path of extracted XML, or nothing
  local x="$OUT/embedded.xml" log="$OUT/extract.log"
  [ ! -e "$x.tmp" ] || mv -f "$x.tmp" "$x.old"
  ( cd "$OUT" && java $JENC -jar "$MUSTANG_JAR" --action extract --source "$IN" \
      --out "$x.tmp" --disable-file-logging >"$log" 2>&1 )
  if [ ! -s "$x.tmp" ] && command -v pdfdetach >/dev/null; then
    # fallback: take the first embedded *.xml attachment via poppler
    local n
    n="$(pdfdetach -list "$IN" 2>>"$log" | grep -iE '^[0-9]+: .*\.xml$' | head -1 | cut -d: -f1)"
    [ -n "$n" ] && pdfdetach -save "$n" -o "$x.tmp" "$IN" >>"$log" 2>&1
  fi
  if [ -s "$x.tmp" ]; then mv -f "$x.tmp" "$x"; echo "$x"; fi
}

echo "== $IN ($KIND) -> reports in $OUT/"
run_mustang
if [ "$KIND" = pdf ]; then
  run_verapdf
  XML="$(extract_xml)"
  if [ -n "$XML" ]; then
    run_kosit "$XML"
  else
    line KoSIT FAIL "no embedded invoice XML could be extracted (see extract.log)"; RC=1
  fi
else
  run_kosit "$IN"
fi
[ $RC -eq 0 ] && echo "RESULT   PASS" || echo "RESULT   FAIL"
exit $RC
