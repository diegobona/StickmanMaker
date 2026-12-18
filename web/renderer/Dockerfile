FROM node:24-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
RUN apt-get -o Acquire::Retries=5 update && apt-get -o Acquire::Retries=5 install -y --no-install-recommends ca-certificates python3-venv libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"
COPY requirements.txt ./
RUN --mount=type=cache,target=/root/.cache/pip pip install --only-binary=:all: --timeout 60 -r requirements.txt
RUN ln -s "$(python -c 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())')" /usr/local/bin/ffmpeg && ffmpeg -version
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit --ignore-scripts && node -e "require('@napi-rs/canvas').createCanvas(8,8)"
COPY vendor ./vendor
COPY deps/*.whl /opt/models/
RUN --mount=type=cache,target=/root/.cache/pip pip install --timeout 60 "spacy==3.8.11" /opt/models/*.whl && python -c "import spacy; spacy.load('en_core_web_sm')"
COPY story ./story
COPY *.py ./
USER node
EXPOSE 8080
CMD ["python","/app/server.py"]
