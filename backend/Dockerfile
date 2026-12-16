# Use a lightweight Python base image
FROM python:3.10-slim

ENV PYTHONUNBUFFERED=1

# Set the working directory inside the container
WORKDIR /app

# Copy requirements and install
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy the FastAPI code
COPY . .

# Expose the port FastAPI runs on
EXPOSE 8000

# Command to start the server (respects Render's $PORT, defaults to 8000 locally)
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]