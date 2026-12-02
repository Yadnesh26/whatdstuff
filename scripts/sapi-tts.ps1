# Offline narration via the Windows built-in SAPI voices (System.Speech).
# Called by make-narration.mjs --engine sapi; not meant to be run by hand.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/sapi-tts.ps1 `
#     -TextFile <utf8 .txt> -WavFile <out .wav> [-Rate 0] [-Voice "Microsoft David Desktop"]
#
# Writes the take to -WavFile and prints a JSON array to stdout, one entry per
# word SAPI spoke: { p: char position in the text, n: char count, ms: audio
# position the word STARTS at }. make-narration turns that into the same
# timings.json / words.json the ElevenLabs single-take writes.
#
# The progress handler is C#, not a PowerShell scriptblock: SpeechSynthesizer
# raises SpeakProgress on a worker thread, where a scriptblock has no runspace
# and silently never runs.
param(
  [Parameter(Mandatory = $true)][string]$TextFile,
  [Parameter(Mandatory = $true)][string]$WavFile,
  [int]$Rate = 0,
  [string]$Voice = ''
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
Add-Type -ReferencedAssemblies System.Speech -TypeDefinition @'
using System.Globalization;
using System.Speech.AudioFormat;
using System.Speech.Synthesis;
using System.Text;
public static class SapiTake {
  public static string Run(string text, string wav, int rate, string voice) {
    var sb = new StringBuilder("[");
    var gate = new object();
    bool first = true;
    using (var s = new SpeechSynthesizer()) {
      if (!string.IsNullOrEmpty(voice)) s.SelectVoice(voice);
      s.Rate = rate;
      // Pin the format: with the default overload, AudioPosition is reported on
      // the engine's own clock and ran 1.36x the real file length (78.8 s take,
      // last word "at" 107 s), which stretched the whole exported timeline.
      s.SetOutputToWaveFile(wav, new SpeechAudioFormatInfo(16000, AudioBitsPerSample.Sixteen, AudioChannel.Mono));
      s.SpeakProgress += (o, e) => {
        lock (gate) {
          if (!first) sb.Append(',');
          first = false;
          sb.Append("{\"p\":").Append(e.CharacterPosition)
            .Append(",\"n\":").Append(e.CharacterCount)
            .Append(",\"ms\":").Append(e.AudioPosition.TotalMilliseconds.ToString(CultureInfo.InvariantCulture))
            .Append('}');
        }
      };
      s.Speak(text);
      s.SetOutputToNull();
    }
    lock (gate) { sb.Append(']'); return sb.ToString(); }
  }
}
'@
$text = Get-Content -Raw -Encoding UTF8 -LiteralPath $TextFile
[SapiTake]::Run($text, $WavFile, $Rate, $Voice)
