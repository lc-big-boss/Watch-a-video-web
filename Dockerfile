FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONUTF8=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && groupadd -g 10001 lumareel && useradd -u 10001 -g lumareel lumareel && mkdir -p /app/var && chown lumareel:lumareel /app/var
COPY . .
USER lumareel
EXPOSE 8777
CMD ["python", "web.py"]
