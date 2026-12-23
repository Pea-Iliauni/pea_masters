"""Made-up profile pages shaped like the real ones on faculty.iliauni.edu.ge (WordPress + Elementor), for the API
tests (tests/api/test_faculty_page.py) and the browser tests' fake faculty site (tests/e2e/fake_clarivate.py)."""


def profile_html(site: str, lang: str, alternate: str, email: str, name: str, position: str, about: str,
                 interests_heading: str, interests: str, publications: str, courses: str) -> str:
    return f"""<!DOCTYPE html><html lang="{lang}"><head>
<link rel="alternate" hreflang="{'en-US' if lang.startswith('ka') else 'ka-GE'}" href="{alternate}" />
<script>var junk = "<p>not text</p>";</script></head><body>
<div class="elementor-widget-theme-post-featured-image"><div><img class="attachment-full"
  src="{site}/wp-content/uploads/2020/04/beridze.png"></div></div>
<ul class="elementor-icon-list-items"><li><span class="elementor-icon-list-icon"><svg class="e-far-envelope">
  <path d="M0"></path></svg></span><span class="elementor-icon-list-text">{email}</span></li></ul>
<ul class="elementor-icon-list-items"><li><a href="{site}/wp-content/uploads/2025/03/beridze-nino.pdf">
  <span class="elementor-icon-list-icon"><svg class="e-far-file-pdf"></svg></span>
  <span class="elementor-icon-list-text">CV</span></a></li></ul>
<h2 class="elementor-heading-title">{name}</h2>
<div class="jet-listing-dynamic-field__content"><p>{position}</p></div>
<div class="e-n-tabs"><div class="e-n-tabs-heading">
  <button class="e-n-tab-title"><span>About</span></button>
  <button class="e-n-tab-title"><span>Publications</span></button>
  <button class="e-n-tab-title"><span>Courses</span></button><button class="e-n-tab-title"><span>More</span></button>
</div><div class="e-n-tabs-content">
  <div role="tabpanel"><div class="jet-listing-dynamic-field__content"><p>{about}</p>
    <h5>{interests_heading}</h5><p>{interests}</p></div></div>
  <div role="tabpanel"><div class="jet-listing-dynamic-field__content"><p>{publications}</p></div></div>
  <div role="tabpanel"><div class="jet-listing-dynamic-field__content">{courses}</div></div>
  <div role="tabpanel"></div>
</div></div></body></html>"""
