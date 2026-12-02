export default {
  id: 'php2shell',
  title: 'How the PHP2Shell Flaw Works',
  summary:
    'In October 2026 governments pulled websites offline over a hole in PHP, the program behind about 7 in 10 websites. It had been there for 14 years. The bug is not in anyone’s website: it is in how PHP cleans up after giving up on a request, and one stuffed upload was enough to turn the mess into commands.',
  accent: '#8892bf',
  // one-line teardown for the library card
  spec: 'CVE-2026-109618 · CVE-2026-109619 · memory limit → emergency jump → cleanup trusts the mess',
  // part names, so search finds this machine by what is inside it
  keywords:
    'php php2shell security vulnerability flaw bug hack exploit remote code execution rce cve-2026-109618 cve-2026-109619 longjmp out of memory memory limit multipart upload use after free stale global state mod_php apache php-fpm patch update web server',
  categories: ['electronics', 'communications'],
};
