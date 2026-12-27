"""FetchPan API client: every endpoint of https://api.fetchpan.com/v1. Python 3.8+, standard library only.

Docs: https://developer.fetchpan.com/docs · Reference: https://developer.fetchpan.com/reference

    from fetchpan import FetchPan

    fp = FetchPan()  # FETCHPAN_API_KEY (or FETCHPAN_TOKEN) from the environment
    job = fp.jobs.create(url="https://pan.quark.cn/s/abc123 提取码：8k2d")
    job = fp.jobs.wait(job["id"])
    link = fp.jobs.create_link(job["id"], tier="free")
    print(link["url"])

Errors are ``FetchPanError``: branch on ``code`` (stable); ``detail`` is for people. A 422 such as
``pick_required`` carries what to send next in ``problem`` (``share_id``, ``files``).
"""

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

API_BASE = "https://api.fetchpan.com/v1"
VERSION = "1.4.0"
# transcription_offered is not here: it waits for you (subtitles.transcribe), not for FetchPan.
WAITING = ("queued", "running", "transcribing", "saving")


class FetchPanError(Exception):
    """A problem answer (RFC 9457) or a failed request."""

    def __init__(self, status, problem=None, headers=None):
        problem = problem or {}
        self.status = status
        self.code = problem.get("code") or ("http_%s" % status if status else "network_error")
        self.detail = problem.get("detail")
        self.request_id = problem.get("request_id") or (headers or {}).get("X-Request-Id")
        after = (headers or {}).get("Retry-After") or problem.get("retry_after_s")
        try:
            self.retry_after = float(after) if after is not None else None
        except ValueError:
            self.retry_after = None
        self.problem = problem
        super().__init__("FetchPan %s %s%s" % (status or "", self.code, ": " + self.detail if self.detail else ""))


def _q(value):
    return urllib.parse.quote(str(value), safe="")


class FetchPan:
    def __init__(self, api_key=None, base_url=API_BASE, max_retries=2, timeout=60, user_agent=None):
        """``api_key``: from https://developer.fetchpan.com/console/keys. ``max_retries``: how many times a 429 or 503
        is sent again after its Retry-After. ``timeout``: seconds per request; long polls get their wait on top."""
        self.api_key = (api_key or os.environ.get("FETCHPAN_API_KEY") or os.environ.get("FETCHPAN_TOKEN") or "").strip()
        self.base_url = base_url.rstrip("/")
        self.max_retries = max_retries
        self.timeout = timeout
        self.user_agent = user_agent or "fetchpan-python/%s (+https://github.com/gpro-teams/social-media-downloader-api)" % VERSION
        self.jobs = _Jobs(self)
        self.shares = _Shares(self)
        self.folders = _Folders(self)
        self.social = _Social(self)
        self.subtitles = _Subtitles(self)
        self.ocr = _Ocr(self)
        self.pdf = _Pdf(self)
        self.drive = _Drive(self)
        self.sites = _List(self, "/sites")
        self.packages = _List(self, "/packages")
        self.account = _Account(self)
        self.checkout = _Checkout(self)

    def request(self, method, path, query=None, body=None, raw=None, content_type=None, idempotency_key=None,
                extra=0):
        """One request; the parsed JSON answer (or the text, for a text answer), or a FetchPanError. ``extra``: seconds on
        top of the timeout, for a request that takes long."""
        if not self.api_key and path not in ("/sites", "/packages"):
            raise FetchPanError(401, {"code": "invalid_token",
                                      "detail": "Set FETCHPAN_API_KEY to an API key from https://developer.fetchpan.com/console/keys."})
        query = {k: v for k, v in (query or {}).items() if v is not None}
        url = self.base_url + path + ("?" + urllib.parse.urlencode(query) if query else "")
        headers = {"Accept": "application/json", "User-Agent": self.user_agent}
        if self.api_key:
            headers["Authorization"] = "Bearer " + self.api_key
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        data = None
        if raw is not None:
            headers["Content-Type"] = content_type or "image/png"
            data = bytes(raw)
        elif body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(body).encode()
        wait = float(query.get("wait") or (body or {}).get("wait") or 0) + extra
        # A POST without an Idempotency-Key is not sent again after a network error: it may have gone through.
        retry_network = method == "GET" or bool(idempotency_key)
        attempt = 0
        while True:
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout + wait) as res:
                    text = res.read().decode("utf-8")
                    return json.loads(text) if text and "json" in (res.headers.get("Content-Type") or "") else text
            except urllib.error.HTTPError as e:
                text = e.read().decode("utf-8", "replace")
                try:
                    problem = json.loads(text)
                except ValueError:
                    problem = {"detail": text[:200]}
                error = FetchPanError(e.code, problem if isinstance(problem, dict) else {}, e.headers)
                if e.code in (429, 503) and attempt < self.max_retries and error.retry_after is not None \
                        and error.retry_after <= 60:
                    time.sleep(error.retry_after or 1)
                    attempt += 1
                    continue
                raise error from None
            except (urllib.error.URLError, OSError) as e:
                if retry_network and attempt < self.max_retries:
                    time.sleep(2 ** attempt)
                    attempt += 1
                    continue
                raise FetchPanError(0, {"code": "network_error", "detail": str(e)}) from e

    def _until(self, poll, timeout):
        end = time.monotonic() + timeout
        while True:
            asked = time.monotonic()
            it = poll()
            if it.get("status") not in WAITING or time.monotonic() >= end:
                return it
            # The API holds each poll open while it works; one that comes back at once is not asked again at once.
            if time.monotonic() - asked < 1:
                time.sleep(2)

    def _pages(self, page):
        cursor = None
        while True:
            got = page(cursor)
            for item in got["data"]:
                yield item
            cursor = got.get("next_cursor") if got.get("has_more") else None
            if not cursor:
                return


class _Jobs:
    def __init__(self, fp):
        self._fp = fp

    def create(self, url=None, password=None, share_id=None, file_id=None, wait=None, idempotency_key=None):
        """Start a job from a link or a whole share text; or, after a pick_required answer, from share_id + file_id."""
        body = {k: v for k, v in {"url": url, "password": password, "share_id": share_id, "file_id": file_id}.items()
                if v is not None}
        return self._fp.request("POST", "/jobs", {"wait": wait}, body, idempotency_key=idempotency_key)

    def get(self, job_id, wait=None):
        return self._fp.request("GET", "/jobs/" + _q(job_id), {"wait": wait})

    def list(self, limit=None, cursor=None, status=None):
        return self._fp.request("GET", "/jobs", {"limit": limit, "cursor": cursor, "status": status})

    def all(self, status=None, limit=None):
        """Every job, newest first, page by page."""
        return self._fp._pages(lambda cursor: self.list(limit=limit, cursor=cursor, status=status))

    def cancel(self, job_id):
        return self._fp.request("POST", "/jobs/%s/cancel" % _q(job_id))

    def create_link(self, job_id, tier="free", max_cost_bytes=None, idempotency_key=None):
        body = {"tier": tier}
        if max_cost_bytes is not None:
            body["max_cost_bytes"] = max_cost_bytes
        return self._fp.request("POST", "/jobs/%s/links" % _q(job_id), body=body, idempotency_key=idempotency_key)

    def wait(self, job_id, timeout=1800):
        """Long-polls until the job is no longer queued or running (or ``timeout`` seconds pass)."""
        return self._fp._until(lambda: self.get(job_id, wait=20), timeout)


class _Shares:
    def __init__(self, fp):
        self._fp = fp

    def open(self, url, password=None):
        body = {"url": url}
        if password is not None:
            body["password"] = password
        return self._fp.request("POST", "/shares", body=body)

    def files(self, share_id, folder_id=None, cursor=None):
        return self._fp.request("GET", "/shares/%s/files" % _q(share_id), {"folder_id": folder_id, "cursor": cursor})


class _Folders:
    """Whole folders of a Quark share."""

    def __init__(self, fp):
        self._fp = fp

    def quote(self, share_id, folder_id=None):
        """What the folder holds and the traffic it uses. Downloads nothing; takes up to a minute."""
        return self._fp.request("POST", "/shares/%s/quote" % _q(share_id),
                                body={"folder_id": folder_id} if folder_id else {}, extra=60)

    def create(self, share_id, folder_id=None, max_cost_bytes=None, idempotency_key=None):
        body = {k: v for k, v in {"share_id": share_id, "folder_id": folder_id, "max_cost_bytes": max_cost_bytes}.items()
                if v is not None}
        return self._fp.request("POST", "/folders", body=body, idempotency_key=idempotency_key, extra=60)

    def get(self, folder_download_id, limit=None, cursor=None):
        """The download and one page of its files."""
        return self._fp.request("GET", "/folders/" + _q(folder_download_id), {"limit": limit, "cursor": cursor})

    def cancel(self, folder_download_id):
        return self._fp.request("POST", "/folders/%s/cancel" % _q(folder_download_id))

    def files(self, folder_download_id, _first=None):
        """Every file as it stands now, page by page."""
        page = _first or self.get(folder_download_id, limit=500)
        while True:
            for item in page["files"]:
                yield item
            if not page.get("next_cursor"):
                return
            page = self.get(folder_download_id, limit=500, cursor=page["next_cursor"])

    def ready(self, folder_download_id, timeout=6 * 3600):
        """Each file once it is ready to download, until the folder is done (or ``timeout`` seconds pass)."""
        end = time.monotonic() + timeout
        given = set()
        while True:
            # The status is read before the files, so once it says done no file can still change after this round.
            first = self.get(folder_download_id, limit=500)
            for item in self.files(folder_download_id, first):
                if item["status"] == "succeeded" and item["index"] not in given:
                    given.add(item["index"])
                    yield item
            if first["status"] != "running" or time.monotonic() >= end:
                return
            time.sleep(5)

    def create_link(self, file, max_cost_bytes=None, idempotency_key=None):
        """A file's fast link, for no more traffic than its part of the quote."""
        cap = file.get("cost_bytes") if max_cost_bytes is None else max_cost_bytes
        if cap is None:
            raise FetchPanError(0, {"code": "cost_unknown",
                                    "detail": "The share gives no size for this file: pass max_cost_bytes."})
        return self._fp.jobs.create_link(file["job_id"], tier="fast", max_cost_bytes=cap, idempotency_key=idempotency_key)


class _Social:
    def __init__(self, fp):
        self._fp = fp

    def create_post(self, url, tier=None, wait=None, idempotency_key=None):
        body = {k: v for k, v in {"url": url, "tier": tier, "wait": wait}.items() if v is not None}
        return self._fp.request("POST", "/social/posts", body=body, idempotency_key=idempotency_key)

    def get_post(self, post_id, wait=None):
        return self._fp.request("GET", "/social/posts/" + _q(post_id), {"wait": wait})

    def download(self, url, tier=None, timeout=300):
        """The post once its files are ready (or ``timeout`` seconds pass)."""
        post = self.create_post(url, tier=tier, wait=20)
        if post["status"] not in WAITING:
            return post
        return self._fp._until(lambda: self.get_post(post["id"], wait=20), timeout)


class _Subtitles:
    def __init__(self, fp):
        self._fp = fp

    def create(self, url, wait=None, idempotency_key=None):
        return self._fp.request("POST", "/subtitles", {"wait": wait}, {"url": url}, idempotency_key=idempotency_key)

    def get(self, subtitles_id, wait=None):
        return self._fp.request("GET", "/subtitles/" + _q(subtitles_id), {"wait": wait})

    def transcribe(self, subtitles_id, idempotency_key=None):
        """Agree to have the speech written out, when the video has no subtitles of its own."""
        return self._fp.request("POST", "/subtitles/%s/transcription" % _q(subtitles_id),
                                idempotency_key=idempotency_key)

    def content(self, subtitles_id, format=None, language=None):
        """JSON segments by default; ``format`` srt, vtt or txt gives the file's text."""
        return self._fp.request("GET", "/subtitles/%s/content" % _q(subtitles_id),
                                {"format": format, "language": language})

    def translate(self, subtitles_id, language, idempotency_key=None):
        return self._fp.request("POST", "/subtitles/%s/translations" % _q(subtitles_id), body={"language": language},
                                idempotency_key=idempotency_key)

    def translation(self, subtitles_id, language):
        return self._fp.request("GET", "/subtitles/%s/translations/%s" % (_q(subtitles_id), _q(language)))

    def wait(self, subtitles_id, timeout=1800):
        return self._fp._until(lambda: self.get(subtitles_id, wait=20), timeout)


class _Ocr:
    def __init__(self, fp):
        self._fp = fp

    def read(self, image, content_type="image/png", idempotency_key=None):
        """The text on a picture: ``image`` is its bytes (or a path), JPEG, PNG, WebP, GIF or AVIF, at most 5 MB."""
        if isinstance(image, (str, os.PathLike)):
            path = os.fspath(image)
            ext = os.path.splitext(path)[1].lower().lstrip(".")
            content_type = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp",
                            "gif": "image/gif", "avif": "image/avif"}.get(ext, content_type)
            with open(path, "rb") as f:
                image = f.read()
        return self._fp.request("POST", "/ocr", raw=image, content_type=content_type, idempotency_key=idempotency_key)


def _some(**fields):
    return {k: v for k, v in fields.items() if v is not None}


class _Pdf:
    """A PDF in another language, its layout kept."""

    def __init__(self, fp):
        self._fp = fp

    def create(self, language, filename=None, first_page=None, last_page=None, password=None, source_id=None,
               idempotency_key=None):
        """Start a translation; its ``upload_url`` takes the PDF. ``source_id``: the pages of an earlier one, no upload."""
        body = _some(language=language, filename=filename, first_page=first_page, last_page=last_page, password=password,
                     source_id=source_id)
        return self._fp.request("POST", "/pdf_translations", body=body, idempotency_key=idempotency_key)

    def upload(self, translation, pdf):
        """Send the PDF (a path or its bytes, at most 100 MB) to a translation's ``upload_url``."""
        url = translation.get("upload_url")
        if not url:
            raise FetchPanError(0, {"code": "no_upload_url", "detail": "This translation takes no PDF any more: create a new one."})
        if isinstance(pdf, (str, os.PathLike)):
            with open(os.fspath(pdf), "rb") as f:
                pdf = f.read()
        # The address is the permission: the API key is not sent there. Not sent again on an error: it may have arrived.
        req = urllib.request.Request(url, data=bytes(pdf), method="PUT",
                                     headers={"User-Agent": self._fp.user_agent, "Content-Type": "application/pdf"})
        try:
            with urllib.request.urlopen(req, timeout=900) as res:
                res.read()
        except urllib.error.HTTPError as e:
            try:
                detail = json.loads(e.read().decode("utf-8", "replace")).get("detail")
            except (ValueError, AttributeError):
                detail = None
            detail = detail if isinstance(detail, dict) else {}
            raise FetchPanError(e.code, {"code": detail.get("code"), "detail": detail.get("message")}, e.headers) from None
        except (urllib.error.URLError, OSError) as e:
            raise FetchPanError(0, {"code": "network_error", "detail": str(e)}) from e

    def get(self, translation_id, wait=None):
        return self._fp.request("GET", "/pdf_translations/" + _q(translation_id), {"wait": wait})

    def list(self):
        return self._fp.request("GET", "/pdf_translations")

    def retry(self, translation_id, idempotency_key=None):
        """Once more for the paragraphs that kept the original (``incomplete``)."""
        return self._fp.request("POST", "/pdf_translations/%s/retry" % _q(translation_id), idempotency_key=idempotency_key)

    def delete(self, translation_id):
        self._fp.request("DELETE", "/pdf_translations/" + _q(translation_id))

    def wait(self, translation_id, timeout=1800):
        return self._fp._until(lambda: self.get(translation_id, wait=20), timeout)

    def translate(self, pdf, language, timeout=1800, **options):
        """All of it: create, upload, wait. ``files.translated`` and ``files.side_by_side`` are the results."""
        if isinstance(pdf, (str, os.PathLike)):
            options.setdefault("filename", os.path.basename(os.fspath(pdf)))
        made = self.create(language, **options)
        self.upload(made, pdf)
        return self.wait(made["id"], timeout)


class _Drive:
    """A member's drive."""

    def __init__(self, fp):
        self._fp = fp

    def get(self):
        """Its room and its folders."""
        return self._fp.request("GET", "/drive")

    def files(self, folder_id=None, limit=None, cursor=None):
        return self._fp.request("GET", "/drive/files", {"folder_id": folder_id, "limit": limit, "cursor": cursor})

    def all(self, folder_id=None, limit=None):
        """Every file, newest first, page by page."""
        return self._fp._pages(lambda cursor: self.files(folder_id=folder_id, limit=limit, cursor=cursor))

    def save(self, job_id, folder_id=None, idempotency_key=None):
        """Keep a job's file. Uses the traffic of one fast download, once."""
        return self._fp.request("POST", "/drive/files", body=_some(job_id=job_id, folder_id=folder_id),
                                idempotency_key=idempotency_key)

    def file(self, file_id, wait=None):
        return self._fp.request("GET", "/drive/files/" + _q(file_id), {"wait": wait})

    def wait(self, file_id, timeout=1800):
        """Long-polls until the file is in the drive, or failed."""
        return self._fp._until(lambda: self.file(file_id, wait=20), timeout)

    def create_link(self, file_id, idempotency_key=None):
        """A download URL that uses no traffic and works for 12 hours."""
        return self._fp.request("POST", "/drive/files/%s/links" % _q(file_id), idempotency_key=idempotency_key)

    def delete(self, file_id):
        self._fp.request("DELETE", "/drive/files/" + _q(file_id))


class _List:
    def __init__(self, fp, path):
        self._fp, self._path = fp, path

    def list(self):
        return self._fp.request("GET", self._path)


class _Account:
    def __init__(self, fp):
        self._fp = fp

    def get(self):
        return self._fp.request("GET", "/me")


class _Checkout:
    def __init__(self, fp):
        self._fp = fp

    def create(self, package_code, method=None, idempotency_key=None):
        """A payment page for a person to open: pass ``url`` on to them."""
        body = {"package_code": package_code}
        if method:
            body["method"] = method
        return self._fp.request("POST", "/checkout_sessions", body=body, idempotency_key=idempotency_key)

    def get(self, order_id):
        return self._fp.request("GET", "/checkout_sessions/" + _q(order_id))
