# CPU inference image for the LifeLink ML service.
#
# Python 3.12 is required: tensorflow-cpu==2.17.1 (pinned for the Keras 3.5.0
# artifacts) publishes no cp313 wheel, and the deep models fail to deserialize
# under a newer Keras.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ML_REQUIRE_AUTH=true \
    LIFELINK_ML_ARTIFACTS=/app/artifacts \
    TF_CPP_MIN_LOG_LEVEL=2

WORKDIR /app

# No apt packages are needed for the native libraries: the pinned wheels vendor
# everything they link against. scikit-learn and xgboost-cpu each ship an
# auditwheel-renamed libgomp (libgomp-a34b3233.so.1.0.0) that is loaded through
# their own RPATH, and the TensorFlow/Keras wheels link no OpenMP runtime at
# all, so nothing here references a bare libgomp.so.1 that slim would have to
# provide. The build-time verification below fails the build if any of that
# stops being true.

# Runtime + deep-learning extras (TensorFlow CPU, Keras 3.5.0) in one layer.
COPY requirements.txt requirements-deep.txt ./
RUN pip install --no-cache-dir -r requirements.txt -r requirements-deep.txt \
    && useradd --create-home --uid 10001 lifelink \
    && chown -R lifelink:lifelink /app

COPY --chown=lifelink:lifelink app ./app
COPY --chown=lifelink:lifelink artifacts ./artifacts
COPY --chown=lifelink:lifelink scripts ./scripts

# Build-time proof that the pinned wheels can deserialize and run every
# checked-in artifact. Metadata alone is not treated as readiness: this loads
# the LSTM/ANN/Autoencoder Keras models, unpickles the sklearn/XGBoost
# artifacts and runs one real inference through each route. Authentication is
# intentionally off for this step so no token value is ever baked into a layer;
# the deployment smoke test re-runs the same script with the real token.
RUN ML_REQUIRE_AUTH=false python scripts/verify_runtime.py \
    > /tmp/runtime-verification.json \
    || (cat /tmp/runtime-verification.json; exit 1)

# Echo a one-line outcome so a plain-progress build log shows that the check
# really ran (and not just that the layer was cached or skipped).
RUN python -c "import json; d=json.load(open('/tmp/runtime-verification.json')); print('build-time verification: ok=%s checks=%d failures=%s' % (d['ok'], len(d['models']), d['failures']))"

USER lifelink

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/livez', timeout=3)"]

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
